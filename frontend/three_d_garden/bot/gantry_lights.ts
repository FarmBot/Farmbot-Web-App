import type { RootState } from "@react-three/fiber";
import { castArray, range } from "lodash";
import {
  DirectionalLight, Group, InstancedMesh, Light, Mesh,
  MeshDepthMaterial, Object3D, Scene, SpotLight, Texture, WebGLRenderTarget,
} from "three";
import { PRESETS } from "../config";

export const gantryLights = (width: number) => {
  const spacing = 300;
  const offsets = range(0, width, spacing);
  // Each shadow map renders the garden again. Distribute up to four
  // along the beam while keeping all LEDs lit.
  const shadowStride = Math.ceil(offsets.length / 4);
  return offsets.map((offset, index) => ({
    yOffset: offset + spacing / 2,
    castShadow: index % shadowStride == 0,
  }));
};

const BATCH_SIZE = 32;

// Variance shadow maps include receivers as well as casters.
const isShadowMesh = (object: Object3D): object is Mesh =>
  object instanceof Mesh && (object.castShadow || object.receiveShadow);

// Use the shadow target to prepare linear programs without drawing into it.
const prepareOffscreen = (
  { gl, camera, scene }: RootState,
  batch: Group,
  lit: Scene,
  shadowObjects: Object3D[],
  depth: MeshDepthMaterial,
) => {
  const sun = lit.children.find(o => o instanceof DirectionalLight);
  const target = sun?.shadow.map;
  if (!(target instanceof WebGLRenderTarget) || gl.getRenderTarget()) { return; }
  const variants = new Set<string>();
  const originalMap = depth.map;
  try {
    gl.setRenderTarget(target);
    // Outlines and tool previews use the garden's linear offscreen programs.
    gl.compile(batch, camera, scene);
    // Three's compile() skips the shadow pass. Prepare its depth variants once.
    for (const object of shadowObjects.filter(isShadowMesh)) {
      const instanced = object instanceof InstancedMesh;
      for (const material of castArray(object.material)) {
        const side = material.shadowSide ?? material.side;
        const map = "map" in material && material.map instanceof Texture
          ? material.map
          : originalMap;
        const key = [instanced, side, map?.channel].join();
        if (variants.has(key)) { continue; }
        variants.add(key);
        depth.side = side;
        depth.map = map;
        const mesh = instanced
          ? new InstancedMesh(object.geometry, depth, 0)
          : new Mesh(object.geometry, depth);
        gl.compile(mesh, camera, lit);
      }
    }
  } finally {
    depth.map = originalMap;
    gl.setRenderTarget(null); // eslint-disable-line no-null/no-null
  }
};

export const prepareGantryLightBatch = (
  state: RootState,
  width: number,
  index: number,
  depth: MeshDepthMaterial,
) => {
  // Custom beam lengths can request more lights than the GPU supports.
  // Leave those shaders to the normal on-demand path.
  if (!(width > 0 && width <= PRESETS["Genesis XL"].beamLength)) { return false; }

  const { gl, scene, camera } = state;
  const objects: Object3D[] = [];
  scene.traverse(object => {
    if ("material" in object) { objects.push(object); }
  });
  const start = index * BATCH_SIZE;
  const batch = new Group();
  // Borrow the live renderables for compile only. add() would reparent them.
  batch.children = objects.slice(start, start + BATCH_SIZE);
  // Three caches lights per target scene. Keep speculative lights out of
  // the live cache and include the same environment and visible lights.
  const lit = new Scene();
  lit.environment = scene.environment;
  lit.fog = scene.fog;
  scene.traverseVisible(object => {
    if (object instanceof Light) { lit.children.push(object); }
  });
  gantryLights(width).forEach(({ castShadow }) => {
    const light = new SpotLight();
    light.castShadow = castShadow;
    lit.add(light);
  });
  gl.compile(batch, camera, lit);
  prepareOffscreen(state, batch, lit, index == 0 ? objects : [], depth);
  // Restore the active material programs before the next visible frame.
  gl.compile(batch, camera, scene);
  return start + BATCH_SIZE < objects.length;
};
