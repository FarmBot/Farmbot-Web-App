import {
  BufferGeometry, Float32BufferAttribute, MathUtils, Triangle, Vector3,
} from "three";

interface Edge {
  from: number;
  to: number;
  normal: Vector3;
}

// Weld coincident vertices across UV seams at EdgesGeometry's 4-place precision,
// then use numeric vertex pairs instead of building strings for every edge.
export const modelCreases = (source: BufferGeometry, angle: number) => {
  const position = source.getAttribute("position");
  const index = source.getIndex();
  const count = position.count;
  const vertices = new Map<number | string, number>();
  const ids = new Uint32Array(count);
  const v = new Vector3();
  const previous = new Vector3();
  for (let i = 0; i < count; i++) {
    const { x, y, z } = v.fromBufferAttribute(position, i)
      .multiplyScalar(1e4).round();
    // Use the hash only for lookup. Distinct vertices must never weld.
    // eslint-disable-next-line no-bitwise
    const hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663)
      ^ Math.imul(z, 83492791);
    const match = vertices.get(hash);
    if (match === undefined) {
      vertices.set(hash, i);
      ids[i] = i;
    } else if (previous.fromBufferAttribute(position, match)
      .multiplyScalar(1e4).round().equals(v)) {
      ids[i] = match;
    } else {
      const key = `${x},${y},${z}`;
      ids[i] = vertices.get(key) ?? i;
      vertices.set(key, ids[i]);
    }
  }

  // Keep paired keys to ignore duplicate edges in the same direction.
  const edges = new Map<number, Edge | undefined>();
  const threshold = Math.cos(MathUtils.degToRad(angle));
  const points: number[] = [];
  const line = (from: number, to: number) => {
    v.fromBufferAttribute(position, from).toArray(points, points.length);
    v.fromBufferAttribute(position, to).toArray(points, points.length);
  };
  const visit = (from: number, to: number, normal: Vector3) => {
    const reverse = ids[to] * count + ids[from];
    const adjacent = edges.get(reverse);
    if (adjacent) {
      if (normal.dot(adjacent.normal) <= threshold) { line(from, to); }
      edges.set(reverse, undefined);
    } else {
      const key = ids[from] * count + ids[to];
      if (!edges.has(key)) { edges.set(key, { from, to, normal }); }
    }
  };
  const triangle = new Triangle();
  const size = index?.count ?? position.count;
  for (let i = 0; i < size; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    if (ids[a] == ids[b] || ids[b] == ids[c] || ids[c] == ids[a]) { continue; }
    const normal = triangle.setFromAttributeAndIndices(position, a, b, c)
      .getNormal(new Vector3());
    visit(a, b, normal);
    visit(b, c, normal);
    visit(c, a, normal);
  }
  edges.forEach(edge => { if (edge) { line(edge.from, edge.to); } });
  return new BufferGeometry().setAttribute(
    "position", new Float32BufferAttribute(points, 3));
};
