import axios from "axios";
import { SpecialStatus, TaggedPoint, uuid } from "farmbot";
import { chunk, partition, throttle, uniqBy } from "lodash";
import { urlFor } from "../api/crud";
import { Actions } from "../constants";
import {
  pendingGridSaves, startTracking, stopTracking,
} from "../connectivity/data_consistency";
import { t } from "../i18next_wrapper";
import { appIsReadonly } from "../read_only_mode/app_is_read_only";
import { GetState } from "../redux/interfaces";
import { sanitizeError } from "../resources/actions";
import { applyResourceUpdate } from "../resources/reducer_support";
import { toastErrors } from "../toast_errors";
import { defensiveClone, equals } from "../util/util";

interface Outcome {
  point: TaggedPoint;
  body?: TaggedPoint["body"];
  err?: unknown;
  deleted?: boolean;
}

type Result = TaggedPoint["body"] | { error: Record<string, string> };

const saveBatch = async (points: TaggedPoint[], getState: GetState):
  Promise<Outcome[]> => {
  if (appIsReadonly(getState().resources.index)) {
    const err = { response: { data: t("Application is in read-only mode.") } };
    return points.map(point => ({ point, err }));
  }
  const verb = points[0].body.id ? "patch" : "post";
  const rows = points.map(({ body }) => ({ label: uuid(), body }));
  rows.forEach(({ label }) => {
    if (verb == "post") { pendingGridSaves.set(label, { kind: "Point" }); }
    startTracking(label);
  });
  let data: Result[] = [];
  let failure: unknown;
  try {
    data = (await axios[verb]<Result[]>(urlFor("Point") + "batch",
      rows, { timeout: 60000 })).data;
  } catch (err) {
    failure = sanitizeError(err);
  }
  return rows.map(({ label, body }, i) => {
    const point = points[i];
    // A sync can confirm a creation before its HTTP response arrives.
    const sync = pendingGridSaves.get(label);
    pendingGridSaves.delete(label);
    if (sync?.deleted) { return { point, deleted: true }; }
    const result = (sync?.body as TaggedPoint["body"] | undefined) ?? data?.[i];
    if (result && typeof result == "object") {
      if ("error" in result) {
        stopTracking(label);
        return { point, err: { response: { status: 422, data: result.error } } };
      }
      if (result.id && (!body.id || result.id === body.id)) {
        return { point, body: result };
      }
    }
    stopTracking(label);
    const err = failure ?? { response: { data: t("Invalid point response.") } };
    return { point, err };
  });
};

// Serialize overlapping selections, including edits to a draft awaiting its ID.
const writes = new Map<string, Promise<void>>();

export const bulkUpdatePoints = (
  points: TaggedPoint[], update: Partial<TaggedPoint["body"]>,
) => async (dispatch: Function, getState: GetState) => {
  const { references } = getState().resources.index;
  const payload: TaggedPoint[] = [];
  uniqBy(points, "uuid").forEach(({ uuid }) => {
    const current = references[uuid];
    if (current?.kind != "Point") { return; }
    const saving = current.specialStatus == SpecialStatus.SAVING;
    if (saving && !current.body.id && !writes.has(uuid)) { return; }
    const point = defensiveClone(current);
    applyResourceUpdate(point, update);
    if (current.specialStatus != SpecialStatus.DIRTY
      && (current.body.id || saving)
      && equals(current.body, point.body)) { return; }
    point.specialStatus = SpecialStatus.SAVING;
    payload.push(point);
  });
  if (!payload.length) { return []; }
  dispatch({ type: Actions.BATCH_INIT, payload });
  const accepted = getState().resources.index.references;
  const selected = payload.filter(p => accepted[p.uuid] === p);
  const failed: TaggedPoint[] = [];
  const messages = new Set<string>();

  const current = (point: TaggedPoint) => {
    const item = getState().resources.index.references[point.uuid];
    return item?.kind == "Point" ? item : undefined;
  };
  const pending = (point: TaggedPoint) => {
    const item = current(point);
    return writes.get(point.uuid) === request
      && item?.specialStatus == SpecialStatus.SAVING
      && equals(item.body, point.body);
  };

  // Avoid rebuilding the garden indexes after every response.
  const results: Outcome[] = [];
  const publish = throttle(() => {
    const updates: TaggedPoint[] = [];
    results.splice(0).forEach(({ point, body, err, deleted }) => {
      const item = current(point);
      if (!item) { return; }
      if (deleted) {
        dispatch({ type: Actions.DESTROY_RESOURCE_OK, payload: item });
        return;
      }
      if (!pending(point)) {
        if (point.body.id || item.body.id) { return; }
        // Keep edits to a draft. Never retry an unconfirmed creation as a POST.
        if (body) {
          updates.push({ ...item, body: { ...item.body, id: body.id } });
          return;
        }
      }
      if (body) {
        updates.push({ ...point, body, specialStatus: SpecialStatus.SAVED });
      } else {
        failed.push(point);
        const reason = JSON.stringify(err);
        if (!messages.has(reason)) {
          messages.add(reason);
          toastErrors({ err });
        }
        const dirty = { ...item, err, specialStatus: SpecialStatus.DIRTY };
        updates.push(dirty);
      }
    });
    if (updates.length) {
      dispatch({ type: Actions.SAVE_POINTS_RESULT, payload: updates });
    }
  }, 500, { leading: false });

  const save = async (group: TaggedPoint[]) => {
    for (const batch of chunk(group, 100)) {
      const active = batch.filter(pending);
      if (!active.length) { continue; }
      results.push(...await saveBatch(active, getState));
      publish();
      if (!active[0].body.id) { publish.flush(); }
    }
  };

  const previous = new Set(selected.map(p => writes.get(p.uuid)));
  const request: Promise<void> = Promise.allSettled(previous).then(async () => {
    const ready = selected.map(point => {
      const id = current(point)?.body.id;
      return !point.body.id && id
        ? { ...point, body: { ...point.body, id } }
        : point;
    });
    const [existing, drafts] = partition(ready, p => !!p.body.id);
    await save(existing);
    await save(drafts);
    publish.flush();
  });
  selected.forEach(p => writes.set(p.uuid, request));
  try {
    await request;
    return failed;
  } finally {
    selected.forEach(p => {
      if (writes.get(p.uuid) === request) { writes.delete(p.uuid); }
    });
  }
};
