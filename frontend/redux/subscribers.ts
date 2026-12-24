import { Everything } from "../interfaces";
import { Store, EnvName } from "./interfaces";
import { all } from "../resources/selectors";
import { getWebAppConfig } from "../resources/getters";
import { ResourceIndex } from "../resources/interfaces";

export function stopThem(event: BeforeUnloadEvent) {
  event.preventDefault();
  return "You have unsaved work.";
}

/** Determine when to notify users about unsaved changes (stop auto-discard). */
const shouldStop = (index: ResourceIndex) => {
  const config = getWebAppConfig(index)?.body;
  if (!localStorage.getItem("session") || config?.discard_unsaved) {
    return false;
  }
  const resources = all(index);
  Object.values(index.savingGrids || {}).forEach(grid => resources.push(...grid));
  const dirty = resources.filter(r => r.specialStatus);
  return dirty.length > 0 &&
    !(config?.discard_unsaved_sequences && dirty.some(r => r.kind == "Sequence"));
};

/** Subscribe to the store. Stop the user from exiting if any part of the
 * state tree contains `dirty` resources that can't be discarded. */
export function unsavedCheck(state: Everything) {
  shouldStop(state.resources.index)
    ? window.addEventListener("beforeunload", stopThem)
    : window.removeEventListener("beforeunload", stopThem);
}

interface Subscription { fn: (state: Everything) => void; env: EnvName; }

/** To make it easier to manage all things watching the state tree,
 * we keep subscriber functions in this array. */
const subscriptions: Subscription[] = [{ env: "*", fn: unsavedCheck }];

export function registerSubscribers(store: Store) {
  const ENV_LIST = [process.env.NODE_ENV, "*"];
  subscriptions.forEach(function (s) {
    ENV_LIST.includes &&
      ENV_LIST.includes(s.env) &&
      store.subscribe(() => s.fn?.(store.getState()));
  });
}
