import { GetState } from "../redux/interfaces";
import { handleCreateOrUpdate } from "./auto_sync";
import { maybeDetermineUuid } from "../resources/selectors";
import { destroyOK } from "../resources/actions";
import { DeleteMqttData, MqttDataResult, UpdateMqttData } from "./interfaces";
import { TaggedResource } from "farmbot";
import type { GridItem } from "../resources/interfaces";
import {
  pendingGridSaves, pendingPointDeletes, pendingReadingDeletes,
} from "./data_consistency";

// A grid stays out of the editable index until all its writes settle.
const collectGridChange = (
  data: UpdateMqttData<TaggedResource> | DeleteMqttData<TaggedResource>,
) => {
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

export function handleInbound(dispatch: Function,
  getState: GetState,
  data: MqttDataResult<TaggedResource>) {
  if (pendingGridSaves.size && (data.status == "UPDATE" || data.status == "DELETE")
    && collectGridChange(data)) { return; }
  switch (data.status) {
    case "ERR":
    case "SKIP":
      return;
    case "UPDATE":
      return handleCreateOrUpdate(dispatch, getState, data);
    case "DELETE":
      const batch = data.kind == "Point"
        ? pendingPointDeletes.get(data.id)
        : data.kind == "SensorReading" && pendingReadingDeletes.get(data.id);
      if (batch) {
        batch.add(data.id);
        return;
      }
      const i = getState().resources.index;
      const r = i.references[maybeDetermineUuid(i, data.kind, data.id) || "NO"];
      return r ? dispatch(destroyOK(r)) : undefined; // Dont delete untracked.
  }
}
