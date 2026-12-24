import axios from "axios";
import { SpecialStatus, uuid } from "farmbot";
import { busy, error, removeToast, success, warning } from "../toast/toast";
import { GetState } from "../redux/interfaces";
import { API } from "./api";
import { betterCompact, Progress, ProgressCallback, trim } from "../util";
import { chunk, noop, uniq } from "lodash";
import { Point } from "farmbot/dist/resources/api_resources";
import { Actions } from "../constants";
import { t } from "../i18next_wrapper";
import { AxiosErrorResponse, prettyPrintApiErrors } from "../util/errors";
import { appIsReadonly } from "../read_only_mode/app_is_read_only";
import {
  pendingPointDeletes, startTracking, stopTracking,
} from "../connectivity/data_consistency";
import { maybeDetermineUuid } from "../resources/selectors";
import { destroy } from "./crud";

const deleteError = (pointName: string, err: unknown, count?: number) => {
  const message = count
    ? t("{{count}} {{points}} could not be deleted.", { count, points: pointName })
    : t("Some {{points}} failed to delete.", { points: pointName });
  error(trim(`${message}
              ${t("Are they in use by sequences, regimens, or events?")}`));
  const apiError = err as AxiosErrorResponse;
  if (apiError?.response?.data) {
    error(prettyPrintApiErrors(apiError));
  }
};

export const deletePoints = (
  pointName: string, query: Partial<Point>, cb?: ProgressCallback,
) => async (dispatch: Function, getState: GetState) => {
  const url = API.current.pointSearchPath;
  const resp = await axios.post<Point[]>(url, query).catch(err => {
    deleteError(pointName, err);
    new Progress(0, cb || noop).finish();
  });
  if (!resp) { return; }
  const ids = betterCompact(resp.data.map(x => x.id));
  return deletePointsByIds(pointName, ids, cb)(dispatch, getState);
};

const deleteBatch = async (batch: number[]) => {
  const label = uuid();
  try {
    startTracking(label);
    await axios.delete(API.current.pointsPath + batch.join(","), {
      headers: { "X-Farmbot-Rpc-Id": label },
      timeout: 60000,
    });
  } catch (err) {
    stopTracking(label);
    throw err;
  }
};

export const deletePointsByIds = (
  pointName: string, ids: number[], cb?: ProgressCallback,
) => async (dispatch: Function, getState: GetState) => {
  const pending = uniq(ids).filter(id => !pendingPointDeletes.has(id));
  // Keep comma-separated URLs under the 2,083 character limit.
  const chunks = chunk(pending, 179);
  const progress = new Progress(chunks.length, cb || noop);
  if (!pending.length) { return progress.finish(); }
  const { index } = getState().resources;
  if (appIsReadonly(index)) {
    dispatch({ type: Actions.DESTROY_RESOURCE_START, payload: {} });
    return progress.finish();
  }
  const counts = { num: pending.length, points: pointName };
  const idPrefix = `delete-points-${pending[0]}-`;
  if (chunks.length > 1) {
    busy(t("Deleting {{num}} {{points}}...", counts), { idPrefix });
  }
  const deleted = new Set<number>();
  const uuids = betterCompact(pending.map(id =>
    maybeDetermineUuid(index, "Point", id)));
  pending.forEach(id => pendingPointDeletes.set(id, deleted));
  dispatch({ type: Actions.DELETE_POINT_START, payload: uuids });

  const results = await Promise.allSettled(chunks.map(async batch => {
    await deleteBatch(batch);
    batch.forEach(id => deleted.add(id));
    progress.inc();
  }));
  pending.forEach(id => pendingPointDeletes.delete(id));
  dispatch({
    type: Actions.DELETE_POINT_OK,
    payload: { pending: uuids, deleted: [...deleted] },
  });
  progress.finish();
  if (chunks.length > 1) { removeToast(idPrefix); }
  const failure = results.find(r => r.status == "rejected");
  if (failure && deleted.size < pending.length) {
    deleteError(pointName, failure.reason, pending.length - deleted.size);
  } else {
    success(t("Deleted {{num}} {{points}}", counts));
  }
};

export const deleteSelectedPoints = (uuids: string[]) =>
  async (dispatch: Function, getState: GetState) => {
    const { references } = getState().resources.index;
    const ids: number[] = [];
    const others: Promise<unknown>[] = [];
    let saving = false;
    uuids.forEach(uuid => {
      const resource = references[uuid];
      if (resource?.kind != "Point" && resource?.kind != "PlantTemplate") {
        return;
      }
      if (!resource.body.id && resource.specialStatus == SpecialStatus.SAVING) {
        saving = true;
      } else if (resource.kind == "Point" && resource.body.id) {
        ids.push(resource.body.id);
      } else {
        // Unsaved points and saved garden templates use their own delete path.
        const request = dispatch(destroy(uuid, true)) as Promise<unknown>;
        others.push(request.catch(noop));
      }
    });
    if (saving) {
      warning(t("Some objects are still saving. Delete them after saving."));
    }
    const remove = deletePointsByIds(t("objects"), ids);
    await Promise.all([remove(dispatch, getState), ...others]);
  };
