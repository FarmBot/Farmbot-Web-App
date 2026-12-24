import { groupBy, sortBy, uniqBy } from "lodash";
import { TaggedPoint, TaggedSensorReading } from "farmbot";

export const distance = (
  p1: { x: number, y: number },
  p2: { x: number, y: number },
) =>
  Math.pow(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2), 0.5);

export const findNearest = <T extends TaggedPoint | TaggedSensorReading>(
  from: { x: number, y: number },
  available: T[],
): T | undefined => {
  let nearest: T | undefined;
  let best = Infinity;
  for (const point of available) {
    const { x, y } = point.body;
    if (x === undefined || y === undefined) { continue; }
    const d = distance({ x, y }, from);
    if (d < best) {
      nearest = point;
      best = d;
    }
  }
  return nearest;
};

export const nn = (pathPoints: TaggedPoint[]) => {
  const available = uniqBy(pathPoints, p => p.uuid);
  const ordered: TaggedPoint[] = [];
  let from = { x: 0, y: 0 };
  while (available.length) {
    const nearest = findNearest(from, available);
    if (!nearest) { break; }
    ordered.push(nearest);
    from = { x: nearest.body.x, y: nearest.body.y };
    available.splice(available.indexOf(nearest), 1);
  }
  return ordered;
};

export const alternating = (pathPoints: TaggedPoint[], axis: "xy" | "yx") => {
  const primary = axis == "xy" ? "x" : "y";
  const secondary = axis == "xy" ? "y" : "x";
  const rows = groupBy(pathPoints, p => p.body[primary]);
  return sortBy(Object.values(rows), row => row[0].body[primary])
    .flatMap((points, index) => {
      const row = sortBy(points, p => p.body[secondary]);
      return index % 2 == 0 ? row : row.reverse();
    });
};
