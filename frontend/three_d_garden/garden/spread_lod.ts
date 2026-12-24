import React from "react";
import { Camera, InstancedMesh, Matrix4, Vector3 } from "three";
import { SPREAD_LEVELS } from "./geometry_detail";

export const spreadLevel = (diameter: number, previous?: number) => {
  for (let i = SPREAD_LEVELS.length - 1; i > 0; i--) {
    // Keep a little overlap so small camera movements don't toggle levels.
    const threshold = SPREAD_LEVELS[i].pixels;
    if (diameter >= (previous != undefined && previous >= i
      ? threshold * 0.9
      : threshold)) { return i; }
  }
  return 0;
};

export const createSpreadLod = () => {
  const levels = SPREAD_LEVELS.map(({ segments }) => ({
    segments,
    ref: React.createRef<InstancedMesh>(),
    indices: [] as number[],
  }));
  const view = new Matrix4();
  const next = new Matrix4();
  const previous: number[] = [];
  let scale = 0;
  let worldScale = 1;
  let perspective = false;

  const begin = (camera: Camera, height: number, dirty: boolean) => {
    const root = levels[0].ref.current;
    if (!root) { return false; }
    root.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    next.multiplyMatrices(camera.matrixWorldInverse, root.matrixWorld);
    const projection = camera.projectionMatrix.elements;
    worldScale = root.matrixWorld.getMaxScaleOnAxis();
    const nextScale = height * projection[5] * worldScale;
    const nextPerspective = projection[11] != 0;
    // Ignore floating-point drift from OrbitControls at rest. Compare with
    // the last rendered view so intentional slow movement accumulates.
    if (!dirty && nextScale == scale && perspective == nextPerspective
      && view.elements.every((value, i) =>
        Math.abs(value - next.elements[i]) < 1e-8)) { return false; }
    scale = nextScale;
    perspective = nextPerspective;
    view.copy(next);
    levels.forEach(({ ref, indices }) => {
      indices.length = 0;
      if (ref.current) { ref.current.count = 0; }
    });
    return true;
  };

  const add = (index: number, position: Vector3, radius: number) => {
    const e = view.elements;
    const depth = perspective
      ? -(e[2] * position.x + e[6] * position.y + e[10] * position.z + e[14])
      : 1;
    // Use the coarsest mesh behind the camera, but keep spheres that
    // cross the camera plane detailed. Other views may still see them.
    const diameter = depth < -radius * worldScale
      ? 0
      : radius * scale / Math.max(depth, 0.001);
    const level = spreadLevel(diameter, previous[index]);
    previous[index] = level;
    const batch = levels[level];
    batch.indices.push(index);
    return batch.ref.current;
  };

  const finish = () => {
    levels.forEach(({ ref }) => {
      const mesh = ref.current;
      if (!mesh?.count) { return; }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) { mesh.instanceColor.needsUpdate = true; }
    });
  };

  return { levels, begin, add, finish };
};
