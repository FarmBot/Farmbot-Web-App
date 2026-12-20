import { GetState } from "../redux/interfaces";
import { handleCreateOrUpdate } from "./auto_sync";
import { maybeDetermineUuid } from "../resources/selectors";
import { destroyOK } from "../resources/actions";
import { DeleteMqttData, MqttDataResult, UpdateMqttData } from "./interfaces";
import { TaggedResource } from "farmbot";
import type { GridItem } from "../resources/interfaces";
import {
  outstandingRequests, pendingGridSaves, pendingPointDeletes, pendingReadingDeletes,
} from "./data_consistency";

export type Change =
  | UpdateMqttData<TaggedResource>
  | DeleteMqttData<TaggedResource>;

// A grid stays out of the editable index until all its writes settle.
const collectGridChange = (data: Change) => {
  if (data.kind != "Point" && data.kind != "PlantTemplate") { return false; }
  if (data.status == "UPDATE") {
    const own = pendingGridSaves.get(data.sessionId);
    if (own?.kind == data.kind && (!own.body || own.body.id == data.id)) {
      own.body ??= data.body as GridItem["body"];
      return true;
    }
  }
  const write = [...pendingGridSaves.values()].find(item =>
    item.kind == data.kind && item.body?.id == data.id);
  if (!write) { return false; }
  if (data.status == "DELETE") {
    write.deleted = true;
  } else {
    write.body = data.body as GridItem["body"];
  }
  return true;
};

const collectDelete = ({ kind, id }: DeleteMqttData<TaggedResource>) => {
  const batch = kind == "Point"
    ? pendingPointDeletes.get(id)
    : kind == "SensorReading" && pendingReadingDeletes.get(id);
  return batch && batch.add(id);
};

export function handleInbound(dispatch: Function,
  getState: GetState,
  data: MqttDataResult<TaggedResource>,
  enqueue?: (change: Change) => void) {
  if (data.status == "ERR" || data.status == "SKIP") { return; }
  if (pendingGridSaves.size && collectGridChange(data)) { return; }
  if (data.status == "DELETE" && collectDelete(data)) { return; }
  if (enqueue) {
    if (data.status == "DELETE" || !outstandingRequests.all.has(data.sessionId)) {
      enqueue(data);
    }
    return;
  }
  if (data.status == "UPDATE") {
    return handleCreateOrUpdate(dispatch, getState, data);
  }
  const i = getState().resources.index;
  const r = i.references[maybeDetermineUuid(i, data.kind, data.id) || "NO"];
  return r ? dispatch(destroyOK(r)) : undefined;
}
