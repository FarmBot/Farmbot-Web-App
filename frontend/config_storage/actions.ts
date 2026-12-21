import { SpecialStatus } from "farmbot";
import { GetState } from "../redux/interfaces";
import { edit, save } from "../api/crud";
import {
  BooleanConfigKey,
  NumberConfigKey,
  StringConfigKey,
} from "farmbot/dist/resources/configs/web_app";
import { getWebAppConfig } from "../resources/getters";
import { ResourceIndex } from "../resources/interfaces";

/** Inverts boolean config key in WebAppConfig object, stored in the API. */
export function toggleWebAppBool(key: BooleanConfigKey) {
  return (dispatch: Function, getState: GetState) => {
    const conf = getWebAppConfig(getState().resources.index);
    if (conf) {
      dispatch(edit(conf, { [key]: !conf.body[key] }));
      dispatch(save(conf.uuid));
    } else {
      throw new Error("Toggled settings before app was loaded.");
    }
  };
}

type WebAppConfigKey =
  BooleanConfigKey
  | NumberConfigKey
  | StringConfigKey;

type WebAppConfigValue = boolean | number | string | undefined;

export type GetWebAppConfigValue = (k: WebAppConfigKey) => WebAppConfigValue;

export function getWebAppConfigValue(getState: GetState) {
  return (key: WebAppConfigKey): WebAppConfigValue => {
    const conf = getWebAppConfig(getState().resources.index);
    return conf && conf.body[key];
  };
}

export function getWebAppConfigValueFromResources(resourceIndex: ResourceIndex) {
  return (key: WebAppConfigKey): WebAppConfigValue => {
    const conf = getWebAppConfig(resourceIndex);
    return conf && conf.body[key];
  };
}

export function setWebAppConfigValue(
  key: WebAppConfigKey | WebAppConfigKey[], value: WebAppConfigValue) {
  const keys = Array.isArray(key) ? key : [key];
  return (dispatch: Function, getState: GetState) => {
    const conf = getWebAppConfig(getState().resources.index);
    if (conf) {
      if (conf.specialStatus == SpecialStatus.SAVED
        && value !== undefined
        && keys.every(k => conf.body[k] === value)) { return; }
      dispatch(edit(conf, Object.fromEntries(keys.map(k => [k, value]))));
      dispatch(save(conf.uuid));
    } else {
      throw new Error("Changed settings before app was loaded.");
    }
  };
}
