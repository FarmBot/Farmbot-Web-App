import axios from "axios";
import { SpecialStatus, TaggedSensorReading } from "farmbot";
import { chunk } from "lodash";
import { API } from "./api";
import { Actions } from "../constants";
import { pendingReadingDeletes } from "../connectivity/data_consistency";
import { t } from "../i18next_wrapper";
import { appIsReadonly } from "../read_only_mode/app_is_read_only";
import { GetState } from "../redux/interfaces";
import { busy, error, removeToast, warning } from "../toast/toast";

export const deleteReadings = (selected: TaggedSensorReading[]) =>
  async (dispatch: Function, getState: GetState) => {
    const readings = selected.filter(r =>
      !r.body.id || !pendingReadingDeletes.has(r.body.id));
    if (!readings.length) { return; }
    if (appIsReadonly(getState().resources.index)) {
      dispatch({ type: Actions.DESTROY_RESOURCE_START, payload: {} });
      return;
    }
    if (readings.some(r => r.specialStatus == SpecialStatus.SAVING)) {
      return warning(t("Please wait for readings to finish saving."));
    }
    const ids = readings.flatMap(r => r.body.id ? [r.body.id] : []);

    const confirmed = new Set<number>();
    ids.forEach(id => pendingReadingDeletes.set(id, confirmed));
    const idPrefix = `delete-readings-${readings[0].uuid}`;
    if (ids.length > 1) {
      busy(t("Deleting {{count}} sensor readings...", { count: readings.length }),
        { idPrefix });
    }
    let deleted = readings;
    try {
      // A live session can accumulate more than the API's retention limit.
      for (const batch of chunk(ids, 2500)) {
        await axios.delete(API.current.sensorReadingPath, {
          data: { ids: batch }, timeout: 60000,
        });
        batch.forEach(id => confirmed.add(id));
      }
    } catch {
      deleted = readings.filter(r => !r.body.id || confirmed.has(r.body.id));
      if (deleted.length < readings.length) {
        error(t("Could not delete all selected sensor readings."));
      }
    } finally {
      ids.forEach(id => pendingReadingDeletes.delete(id));
      if (ids.length > 1) { removeToast(idPrefix); }
    }
    if (deleted.length) {
      dispatch({ type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: deleted });
    }
  };
