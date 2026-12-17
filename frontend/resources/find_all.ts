import { TaggedResource, TaggedPoint } from "farmbot";
import { ResourceIndex } from "./interfaces";
import { isTaggedResource } from "./tagged_resources";
import { assertUuid } from "./util";
import { sortResourcesById } from "../util/util";

/** Check each resource once and sort only the matching results. */
export function findAll<T extends TaggedResource>(
  index: ResourceIndex, kind: T["kind"],
  pointerType?: T extends TaggedPoint ? T["body"]["pointer_type"] : never,
): T[] {
  const results: T[] = [];
  const hidden = kind == "Point" && index.deletingPoints;
  for (const uuid of Object.keys(index.byKind[kind])) {
    if (hidden && hidden[uuid]) { continue; }
    const item = index.references[uuid];
    if (!item || !isTaggedResource(item) || item.kind !== kind) { continue; }
    if (pointerType && item.kind === "Point") {
      assertUuid(kind, item.uuid);
      if (item.body.pointer_type !== pointerType) { continue; }
    }
    results.push(item as T);
  }
  return sortResourcesById(results);
}
