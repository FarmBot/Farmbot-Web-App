import { SpecialStatus, TaggedPoint } from "farmbot";
import { savePending } from "../api/crud";
import { Actions } from "../constants";
import { GetState } from "../redux/interfaces";
import { applyResourceUpdate } from "../resources/reducer_support";
import { defensiveClone, equals } from "../util/util";

/** Rebuild point indexes once for the entire selection, then save each edit. */
export const bulkUpdatePoints = (
  points: TaggedPoint[], update: Partial<TaggedPoint["body"]>,
) => (dispatch: Function, getState: GetState) => {
  const { references } = getState().resources.index;
  const payload: TaggedPoint[] = [];
  points.forEach(({ uuid }) => {
    const current = references[uuid];
    if (current?.kind != "Point") { return; }
    const point = defensiveClone(current);
    applyResourceUpdate(point, update);
    point.specialStatus = SpecialStatus.SAVING;
    payload.push(point);
  });
  dispatch({ type: Actions.BATCH_INIT, payload });
  const accepted = getState().resources.index.references;
  return Promise.allSettled(payload.map(point => {
    if (accepted[point.uuid] !== point) { return; }
    const current = references[point.uuid];
    const status = current && equals(current.body, point.body)
      ? current.specialStatus
      : SpecialStatus.DIRTY;
    return dispatch(savePending(point.uuid, status));
  }));
};
