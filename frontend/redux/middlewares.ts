import { thunk } from "redux-thunk";
import {
  Middleware, applyMiddleware, compose, isAction, StoreEnhancer,
} from "redux";
import { Actions } from "../constants";
import { EnvName } from "./interfaces";
import { stateFetchMiddlewareConfig } from "./state_fetch_middleware";
import { revertToEnglishMiddleware } from "./revert_to_english_middleware";
import { versionChangeMiddleware } from "./version_tracker_middleware";
import { refilterLogsMiddleware } from "./refilter_logs_middleware";

export interface MiddlewareConfig { fn: Middleware; env: EnvName; }

// Position ticks only update the bot. Keep checking state on every tick,
// but leave the large resource index to the full checks on other actions.
const checkMutations: Middleware = api => next => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const invariant = require("redux-immutable-state-invariant").default as
    (options?: { ignore: string[] }) => Middleware;
  const full = invariant()(api)(next);
  const withoutIndex = invariant({ ignore: ["resources.index"] })(api);
  // Keep one continuous snapshot across transitions into and out of motion.
  return withoutIndex(action =>
    isAction(action) && action.type == Actions.DEMO_SET_POSITION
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
