import { Dictionary } from "farmbot";
import i18next from "i18next";
import { memoizeLast } from "./util/memoize_last";

// Reinitializing even the same language replaces its translation store.
const labelsFor = memoizeLast((_language: string, _store: typeof i18next.store) =>
  new Map<string, string>());

export function t(str: string, map?: Dictionary<string | number>): string {
  if (map || !i18next.isInitialized) { return i18next.t(str, map || {}) || ""; }
  const labels = labelsFor(i18next.language, i18next.store);
  const cached = labels.get(str);
  if (cached != undefined) { return cached; }
  const label = i18next.t(str, {}) || "";
  // Some callers pass dynamic text, so bound the cache.
  if (labels.size >= 4096) { labels.clear(); }
  labels.set(str, label);
  return label;
}
