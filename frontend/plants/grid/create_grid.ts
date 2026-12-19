import axios from "axios";
import { SpecialStatus, uuid } from "farmbot";
import { urlFor } from "../../api/crud";
import { Actions } from "../../constants";
import {
  GridWrite, pendingGridSaves, startTracking, stopTracking,
} from "../../connectivity/data_consistency";
import { t } from "../../i18next_wrapper";
import { isSafeError } from "../../interceptor_support";
import { appIsReadonly } from "../../read_only_mode/app_is_read_only";
import { GetState } from "../../redux/interfaces";
import { GridItem } from "../../resources/interfaces";
import { newTaggedResource } from "../../sync/actions";
import { busy, error, removeToast, success } from "../../toast/toast";
import { AxiosErrorResponse, prettyPrintApiErrors } from "../../util/errors";
import { gridResourceKind, initPlantGrid } from "./generate_grid";
import { PlantGridInitOption } from "./interfaces";

const READ_ONLY = "Application is in read-only mode.";
// Share background capacity across grids, leaving room for panel requests.
const activeWrites = new Set<Promise<void>>();

type GridResult = GridItem["body"] | { error: Record<string, string> };

const postItems = async (items: GridItem[], labels: string[]) => {
  const kind = items[0].kind;
  const writes = labels.map(label => {
    const write: GridWrite = { kind };
    pendingGridSaves.set(label, write);
    if (kind == "Point") { startTracking(label); }
    return write;
  });
  try {
    const url = urlFor(kind);
    const results = items.length == 1
      ? [(await axios.post<GridResult>(url, items[0].body, {
        headers: { "X-Farmbot-Rpc-Id": labels[0] }, timeout: 60000,
      })).data]
      : (await axios.post<GridResult[]>(url + "batch",
        items.map(({ body }, i) => ({ label: labels[i], body })),
        { timeout: 60000 })).data;
    let failure: Record<string, string> | undefined;
    writes.forEach((write, i) => {
      const result = results[i];
      if (result && "error" in result) {
        if (!failure || result.error.point_limit) { failure = result.error; }
      } else if (result?.id) {
        write.body ??= result;
      }
    });
    if (failure) {
      throw Object.assign(new Error("Grid validation failed."), {
        response: { data: failure, status: 422 },
      });
    }
    if (writes.some(write => !write.body)) {
      throw new Error("Missing grid item ID.");
    }
  } catch (err) {
    if (writes.every(write => write.body)) { return; }
    writes.forEach((write, i) => {
      if (kind == "Point" && !write.body) { stopTracking(labels[i]); }
    });
    throw err;
  }
};

export const gridError = (err: unknown) => {
  if (err instanceof Error && err.message == READ_ONLY) { return t(READ_ONLY); }
  const apiError = err as AxiosErrorResponse;
  return apiError?.response?.data
    ? prettyPrintApiErrors(apiError)
    : t("Unable to save the grid.");
};

const stopGrid = (err: unknown) => {
  const data = (err as AxiosErrorResponse)?.response?.data;
  return !isSafeError(err) || err.response.status != 422
    || !!(data && typeof data == "object" && data.point_limit);
};

const saveRemaining = async (
  items: GridItem[], labels: string[], readOnly: () => boolean,
) => {
  let reason: string | undefined;
  let stopped = false;
  const requests: Promise<void>[] = [];
  const size = items[0].kind == "Point" ? 100 : 1;
  for (let i = 1; i < items.length; i += size) {
    while (activeWrites.size >= 4) { await Promise.race(activeWrites); }
    if (stopped) { break; }
    if (readOnly()) {
      reason = t(READ_ONLY);
      break;
    }
    const request = postItems(
      items.slice(i, i + size), labels.slice(i, i + size))
      .catch(err => {
        reason ||= gridError(err);
        if (stopGrid(err)) { stopped = true; }
      })
      .finally(() => activeWrites.delete(request));
    activeWrites.add(request);
    requests.push(request);
    // Point batches share a device lock. Stop at the first full batch.
    if (size > 1) { await request; }
  }
  await Promise.all(requests);
  return reason;
};

export const createGrid = (options: PlantGridInitOption, itemType: string) =>
  async (dispatch: Function, getState: GetState) => {
    const readOnly = () => appIsReadonly(getState().resources.index);
    if (readOnly()) { throw new Error(READ_ONLY); }
    const items = newTaggedResource<GridItem>(
      gridResourceKind(options), initPlantGrid(options), SpecialStatus.SAVING);
    const labels = items.map(() => uuid());
    const gridId = options.gridId;
    const count = items.length;

    // Check server limits before committing the preview or posting the rest.
    try {
      await postItems([items[0]], [labels[0]]);
    } catch (err) {
      pendingGridSaves.delete(labels[0]);
      throw err;
    }

    const finish = (reason?: string) => {
      const saved: GridItem[] = [];
      let accepted = 0;
      items.forEach((item, i) => {
        const result = pendingGridSaves.get(labels[i]);
        pendingGridSaves.delete(labels[i]);
        if (!result?.body) { return; }
        accepted++;
        if (!result.deleted) {
          saved.push({ ...item, body: result.body,
            specialStatus: SpecialStatus.SAVED } as GridItem);
        }
      });
      dispatch({ type: Actions.GRID_SAVE_COMPLETE, payload: { gridId, saved } });
      if (accepted == count) {
        success(t("{{ count }} {{ itemType }} added.", { count, itemType }));
      } else {
        error(t("Saved {{ accepted }} of {{ count }} {{ itemType }}.", {
          accepted, count, itemType,
        }) + " " + reason);
      }
    };
    if (count == 1) { return finish(); }
    if (readOnly()) { return finish(t(READ_ONLY)); }
    dispatch({ type: Actions.GRID_SAVE_START, payload: { gridId, items } });
    const idPrefix = `grid-${gridId}`;
    busy(t("Saving {{ count }} {{ itemType }}...", { count, itemType }),
      { idPrefix, noTimer: true });

    void saveRemaining(items, labels, readOnly).then(reason => {
      removeToast(idPrefix);
      finish(reason);
    });
  };
