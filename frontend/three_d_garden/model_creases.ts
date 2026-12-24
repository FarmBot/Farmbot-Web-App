import {
  BufferGeometry, Float32BufferAttribute, MathUtils, Triangle, Vector3,
} from "three";

interface Edge {
  from: number;
  to: number;
  normal: Vector3 | undefined;
  next?: Edge;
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

  // Keep both directions in one bucket. Preserve insertion order separately
  // for boundary lines, including edges crossing a UV seam.
  // Odd capacity keeps the 32-step hash stride of grid edges distributed.
  const buckets = new Array<Edge | undefined>(2 * count + 1);
  const edges: Edge[] = [];
  const threshold = Math.cos(MathUtils.degToRad(angle));
  const points: number[] = [];
  const line = (from: number, to: number) => {
    v.fromBufferAttribute(position, from).toArray(points, points.length);
    v.fromBufferAttribute(position, to).toArray(points, points.length);
  };
  const visit = (from: number, to: number, normal: Vector3) => {
    const a = ids[from];
    const b = ids[to];
    const bucket = (31 * Math.min(a, b) + Math.max(a, b)) % buckets.length;
    // Match the exact endpoints. Newest first, so an unpaired reverse
    // takes precedence over an already paired edge on a non-manifold mesh.
    for (let edge = buckets[bucket]; edge; edge = edge.next) {
      if (ids[edge.from] == a && ids[edge.to] == b) { return; }
      if (ids[edge.from] == b && ids[edge.to] == a && edge.normal) {
        if (normal.dot(edge.normal) <= threshold) { line(from, to); }
        edge.normal = undefined;
        return;
      }
    }
    const edge = { from, to, normal, next: buckets[bucket] };
    buckets[bucket] = edge;
    edges.push(edge);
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
  edges.forEach(edge => { if (edge.normal) { line(edge.from, edge.to); } });
  return new BufferGeometry().setAttribute(
    "position", new Float32BufferAttribute(points, 3));
};
