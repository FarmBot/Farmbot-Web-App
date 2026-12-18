import { SpecialStatus, TaggedPoint } from "farmbot";
import { throttle } from "lodash";
import { savePending } from "../api/crud";
import { Actions } from "../constants";
import { GetState, ReduxAction } from "../redux/interfaces";
import type { GeneralizedError } from "../resources/actions";
import { applyResourceUpdate } from "../resources/reducer_support";
import { defensiveClone, equals } from "../util/util";

/** Rebuild point indexes once for the entire selection, then save each edit. */
export const bulkUpdatePoints = (
  points: TaggedPoint[], update: Partial<TaggedPoint["body"]>,
) => async (dispatch: Function, getState: GetState) => {
  const { references } = getState().resources.index;
  const payload: TaggedPoint[] = [];
  points.forEach(({ uuid }) => {
    const current = references[uuid];
    if (current?.kind != "Point") { return; }
    const point = defensiveClone(current);
    applyResourceUpdate(point, update);
    if (current.specialStatus == SpecialStatus.SAVING
      && equals(current.body, point.body)) { return; }
    point.specialStatus = SpecialStatus.SAVING;
    payload.push(point);
  });
  if (!payload.length) { return []; }
  dispatch({ type: Actions.BATCH_INIT, payload });
  const accepted = getState().resources.index.references;

  // A later edit or deletion wins over a delayed response.
  const pending = (uuid: string) => {
    const current = getState().resources.index.references[uuid];
    return current?.specialStatus == SpecialStatus.SAVING
      && equals(current.body, accepted[uuid]?.body);
  };

  // Coalesce successful responses without waiting for the slowest request.
  const saved: TaggedPoint[] = [];
  const publish = throttle(() => {
    const updates = saved.splice(0).filter(point => pending(point.uuid));
    if (updates.length) {
      dispatch({ type: Actions.SAVE_POINTS_OK, payload: updates });
    }
  }, 200, { leading: false });

  const collect = (action: ReduxAction<TaggedPoint | GeneralizedError>) => {
    const point = action.payload;
    if (!("kind" in point)) {
      if (pending(point.uuid)) { dispatch(action); }
      return;
    }
    // Newly created points need their assigned ID immediately.
    if (!accepted[point.uuid]?.body.id) { return dispatch(action); }
    saved.push({ ...point, specialStatus: SpecialStatus.SAVED });
    publish();
  };

  const results = await Promise.allSettled(payload.map(point => {
    if (accepted[point.uuid] !== point) { return; }
    const current = references[point.uuid];
    const status = current && equals(current.body, point.body)
      ? current.specialStatus
      : SpecialStatus.DIRTY;
    return savePending(point.uuid, status)(collect, getState);
  }));
  publish.flush();
  return payload.filter((_, i) => results[i].status == "rejected");
};
