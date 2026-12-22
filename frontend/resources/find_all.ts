import { TaggedResource, TaggedPoint } from "farmbot";
import { ResourceIndex } from "./interfaces";
import { isTaggedResource } from "./tagged_resources";
import { assertUuid } from "./util";
import { sortResourcesById } from "../util/util";

/** Check each resource once and sort only the matching results. */
function collect<T extends TaggedResource>(
  index: ResourceIndex, kind: T["kind"],
): T[] {
  const results: T[] = [];
  const hidden = kind == "Point" && index.deletingPoints;
  for (const uuid of Object.keys(index.byKind[kind])) {
    if (hidden && hidden[uuid]) { continue; }
    const item = index.references[uuid];
    if (!item || !isTaggedResource(item) || item.kind !== kind) { continue; }
    if (item.kind == "Point") { assertUuid(kind, item.uuid); }
    results.push(item as T);
  }
  return sortResourcesById(results);
}

// Each point selector reads the same sorted snapshot during an update.
const points = new WeakMap<ResourceIndex["byKind"]["Point"], {
  hidden: ResourceIndex["deletingPoints"];
  all: TaggedPoint[];
}>();

export const invalidatePoints = (index: ResourceIndex) =>
  points.delete(index.byKind.Point);

export function findAll<T extends TaggedResource>(
  index: ResourceIndex, kind: T["kind"],
  pointerType?: T extends TaggedPoint ? T["body"]["pointer_type"] : never,
): T[] {
  if (kind != "Point") { return collect<T>(index, kind); }
  const key = index.byKind.Point;
  const hidden = index.deletingPoints;
  let cached = points.get(key);
  if (!cached || cached.hidden !== hidden) {
    cached = { hidden, all: collect<TaggedPoint>(index, "Point") };
    points.set(key, cached);
  }
  return (pointerType
    ? cached.all.filter(point => point.body.pointer_type === pointerType)
    : cached.all.slice()) as T[];
}
