import { Actions } from "../constants";
import { Middleware } from "redux";
import { MiddlewareConfig } from "./middlewares";
import { TaggedWebAppConfig } from "farmbot";
import { SyncResponse } from "../sync/actions";
import { throttledLogRefresh } from "./refresh_logs";

const LOG_RELATED_FIELDS = [
  "success_log", "busy_log", "warn_log", "error_log",
  "info_log", "fun_log", "debug_log", "assertion_log",
] as const;

export type LogField = typeof LOG_RELATED_FIELDS[number];

type ConfigAction = SyncResponse<TaggedWebAppConfig> | {
  type: Actions.SAVE_RESOURCE_OK;
  payload: TaggedWebAppConfig;
};

// The initial sync fetches logs with the settings it just loaded.
export const fn: Middleware = () => {
  const cache: Partial<Record<LogField, number | null>> = {};
  return dispatch => action => {
    const { type, payload } = action as ConfigAction;
    if ((type == Actions.RESOURCE_READY || type == Actions.SAVE_RESOURCE_OK)
      && payload.kind == "WebAppConfig") {
      const config = type == Actions.RESOURCE_READY
        ? payload.body[0]
        : payload;
      let changed = false;
      LOG_RELATED_FIELDS.forEach(key => {
        const value = config?.body[key];
        if (value !== undefined && value !== cache[key]) {
          changed = true;
          cache[key] = value;
        }
      });
      if (changed && type == Actions.SAVE_RESOURCE_OK) {
        throttledLogRefresh(dispatch);
      }
    }
    return dispatch(action);
  };
};

export const refilterLogsMiddleware: MiddlewareConfig = { fn, env: "*" };
