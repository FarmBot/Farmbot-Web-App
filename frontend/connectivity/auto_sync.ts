import { GetState } from "../redux/interfaces";
import { maybeDetermineUuid, maybeFetchUser } from "../resources/selectors";
import { isDemoUser } from "../demo/machine_state";
import { TaggedResource, SpecialStatus } from "farmbot";
import { overwrite, init } from "../api/crud";
import { Actions } from "../constants";
import { Change, handleInbound } from "./auto_sync_handle_inbound";
import {
  SyncPayload, MqttDataResult, Reason, UpdateMqttData,
} from "./interfaces";
import { appliedSnapshots, outstandingRequests } from "./data_consistency";
import { newTaggedResource } from "../sync/actions";
import { isEqual } from "lodash";

export function decodeBinary(payload: Buffer): SyncPayload {
  return JSON.parse((payload).toString());
}

const SKIP_THESE = ["DeviceSerialNumber"]; // Only FBOS Cares about this one.

export function routeMqttData(chan: string, payload: Buffer):
  MqttDataResult<TaggedResource> {
  /** Skip irrelevant messages: only resource auto-sync messages are desired.
   *  eg, `bot/device_#/sync/Resource/#` */
  if (!(chan.split("/")[2] == "sync")) { return { status: "SKIP" }; }

  /** Extract, Validate and scrub the data as it enters the frontend. */
  const parts = chan.split("/");
  if (parts.length !== 5) { return { status: "ERR", reason: Reason.BAD_CHAN }; }

  const id = parseInt(parts.pop() || "0", 10);
  const kind = parts.pop() as TaggedResource["kind"];
  if (SKIP_THESE.includes(kind)) { return { status: "SKIP" }; }
  const { body, args } = decodeBinary(payload);

  if (body) {
    return { status: "UPDATE", body, kind: kind, id, sessionId: args.label };
  } else {
    return { status: "DELETE", kind: kind, id }; // 'null' body means delete.
  }
}

export function asTaggedResource(data: UpdateMqttData<TaggedResource>):
  TaggedResource {
  return newTaggedResource(data.kind, data.body)[0];
}

export const handleCreate =
  (data: UpdateMqttData<TaggedResource>) => init(data.kind, data.body, true);

export const handleUpdate =
  (d: UpdateMqttData<TaggedResource>, uuid: string) => {
    const tr = asTaggedResource(d);
    tr.uuid = uuid;
    return overwrite(tr, tr.body, SpecialStatus.SAVED);
  };

const unchanged = (resource: TaggedResource | undefined,
  data: UpdateMqttData<TaggedResource>) =>
  resource && resource.specialStatus === SpecialStatus.SAVED
  && isEqual(resource.body, data.body);

export function handleCreateOrUpdate(dispatch: Function,
  getState: GetState,
  data: UpdateMqttData<TaggedResource>) {
  const state = getState();
  const { index } = state.resources;
  const hasCopy = maybeDetermineUuid(index, data.kind, data.id);
  const isEcho = outstandingRequests.all.has(data.sessionId);
  // Here be dragons. 🐲 🐉 ⚔ ️🛡️
  // PROBLEM:  You see incoming `UPDATE` messages.
  //           How do you know if it is a new record or an update to
  //           an existing?
  //
  // SOLUTION: Every inbound message has a `sessionId` that matches an entry in
  //           the `outstandingRequests` dictionary. If we have a copy of the
  //           `sessionId` in the `outstandingRequests` object, then you can
  //           disregard the sync message- you probably already got the data
  //           when your AJAX request finished. We call this an "echo"- a
  //           repetition of a data update we already knew about.
  //
  // The ultimate problem: We need to know if the incoming data update was
  // created by us or some other user. That information lets us know if we are
  // UPDATE-ing data or INSERTing data. It also prevents us from double updating
  // data when an update comes in twice.

  if (isEcho) { return true; }

  // Seed broadcasts can arrive after the same records load through the API.
  const existing = hasCopy ? index.references[hasCopy] : undefined;
  if (unchanged(existing, data)) {
    return true;
  }

  // MQTT can replay the bootstrap device after a demo restores its tool.
  if (existing?.kind == "Device" && data.kind == "Device"
    && updatedAt(data.body) <= updatedAt(existing.body)
    && isDemoUser(maybeFetchUser(index)?.body.email)) {
    return true;
  }

  const action = hasCopy ? handleUpdate(data, hasCopy) : handleCreate(data);
  return dispatch(action);
}

// Unknown timestamps retain arrival order.
const updatedAt = (body?: TaggedResource["body"]) =>
  body && "updated_at" in body && body.updated_at
    ? Date.parse(body.updated_at)
    : NaN;

// Publish bursts from another client together. Keep the window bounded even
// during sustained traffic, and drain it before a different kind of change.
export const autoSync = (dispatch: Function, getState: GetState) => {
  const pending = new Map<number, { data: Change, original?: TaggedResource }>();
  let first: Change | undefined;
  let timer: number;

  const lookup = ({ kind, id }: Change) => {
    const { index } = getState().resources;
    const uuid = maybeDetermineUuid(index, kind, id);
    return uuid ? index.references[uuid] : undefined;
  };

  const flush = () => {
    window.clearTimeout(timer);
    const payload: TaggedResource[] = [];
    pending.forEach(({ data, original }) => {
      const current = lookup(data);
      if (data.status == "DELETE") {
        if (current && current.uuid == original?.uuid) { payload.push(current); }
      } else if (isEqual(current, original) ||
        (current && current.specialStatus == SpecialStatus.SAVED &&
          updatedAt(data.body) > updatedAt(current.body))) {
        // Protect intervening local edits, but accept a newer server version.
        const next = asTaggedResource(data);
        if (current) { next.uuid = current.uuid; }
        payload.push(next);
      }
    });
    pending.clear();
    const change = first;
    first = undefined;
    if (!payload.length) { return; }
    if (change?.status == "UPDATE") {
      dispatch({ type: Actions.BATCH_INIT, payload });
    } else if (change?.kind == "Point") {
      const uuids = payload.map(r => r.uuid);
      dispatch({ type: Actions.DELETE_POINT_START, payload: uuids });
      dispatch({
        type: Actions.DELETE_POINT_OK,
        payload: { pending: uuids, deleted: payload.map(r => r.body.id) },
      });
    } else {
      dispatch({ type: Actions.BATCH_DESTROY_RESOURCE_OK, payload });
    }
  };

  const enqueue = (data: Change) => {
    const original = lookup(data);
    if (data.status == "UPDATE") {
      const queued = pending.get(data.id)?.data;
      const time = updatedAt(data.body);
      if (time < updatedAt(original?.body)) { return; }
      if (queued?.status == "UPDATE" && (time < updatedAt(queued.body)
        || isEqual(data.body, queued.body))) { return; }
    }
    if (data.status == "DELETE" ? !original : unchanged(original, data)) {
      pending.delete(data.id);
      return;
    }
    if (!first) {
      first = data;
      timer = window.setTimeout(flush, 16);
    }
    pending.set(data.id, { data, original });
  };

  return (chan: string, payload: Buffer) => {
    const data = routeMqttData(chan, payload);
    if (data.status == "UPDATE" || data.status == "DELETE") {
      if (first && (data.kind != first.kind || data.status != first.status)) {
        flush();
      }
      if (data.status == "UPDATE" && appliedSnapshots.has(data.sessionId)
        && (data.kind == "SavedGarden" || data.kind == "PlantTemplate")) {
        return;
      }
      if (data.kind == "Point" || data.kind == "SensorReading") {
        return handleInbound(dispatch, getState, data, enqueue);
      }
    }
    handleInbound(dispatch, getState, data);
  };
};
