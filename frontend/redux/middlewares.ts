import {
  Middleware, applyMiddleware, compose, isAction, StoreEnhancer,
} from "redux";
import { Actions } from "../constants";
import type { Everything } from "../interfaces";
import { EnvName } from "./interfaces";
import { stateFetchMiddlewareConfig } from "./state_fetch_middleware";
import { revertToEnglishMiddleware } from "./revert_to_english_middleware";
import { versionChangeMiddleware } from "./version_tracker_middleware";
import { refilterLogsMiddleware } from "./refilter_logs_middleware";

export interface MiddlewareConfig { fn: Middleware; env: EnvName; }

const thunk: Middleware = ({ dispatch, getState }) => next => action =>
  typeof action == "function"
    ? action(dispatch, getState, undefined)
    : next(action);

// These frequent UI and demo actions leave the resource index untouched.
// Keep checking other state and check the index on the next ordinary action.
const transientActions = new Set<string>([
  Actions.DEMO_SET_POSITION,
  Actions.DEMO_SET_QUEUE_LENGTH,
  Actions.DEMO_SET_JOB_PROGRESS,
  Actions.DEMO_SET_BUSY,
  Actions.DEMO_TOGGLE_PIN,
  Actions.DEMO_WRITE_PIN,
  Actions.NETWORK_EDGE_CHANGE,
  Actions.CREATE_TOAST,
  Actions.REMOVE_TOAST,
  Actions.SELECT_POINT,
  Actions.HOVER_PLANT_LIST_ITEM,
  Actions.TOGGLE_HOVERED_PLANT,
  Actions.TOGGLE_HOVERED_POINT,
]);

const checkMutations: Middleware = api => next => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const invariant = require("redux-immutable-state-invariant").default as
    (options?: { ignore: string[] }) => Middleware;
  const full = invariant()(api)(next);
  // Track the index reference even when a hover replaces its parent.
  const state: Everything = api.getState();
  const ignore = Object.keys(state.resources.index)
    .map(key => "resources.index." + key);
  const lightweight = invariant({ ignore })(api);
  return lightweight(action =>
    isAction(action) && transientActions.has(action.type)
      ? next(action)
      : full(action));
};

/** To make it easier to manage all things watching the state tree,
 * we keep subscriber functions in this array. */
const mwConfig: MiddlewareConfig[] = [
  { env: "*", fn: thunk },
  { env: "development", fn: checkMutations },
  stateFetchMiddlewareConfig,
  revertToEnglishMiddleware,
  versionChangeMiddleware,
  refilterLogsMiddleware,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getMiddleware(env: EnvName): StoreEnhancer<any, {}> {
  const middlewareFns = mwConfig
    .filter(mwc => (mwc.env === env) || (mwc.env === "*"))
    .map(mwc => mwc.fn);
  const middleware = applyMiddleware(...middlewareFns);
  return compose(middleware);
}
