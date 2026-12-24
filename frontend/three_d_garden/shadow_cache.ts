import type { RootState } from "@react-three/fiber";
import {
  DirectionalLight, DoubleSide, InstancedMesh, InterleavedBufferAttribute,
  Material, Mesh, Object3D, Plane, SpotLight,
} from "three";

const isShadowLight = (object: Object3D) =>
  object instanceof DirectionalLight || object instanceof SpotLight;

// Three has updated world matrices by the time onBeforeRender runs. Compare
// the inputs to the shadow passes here so imperative motion is visible too.
export const setupGardenRenderer = (
  { gl, scene }: Pick<RootState, "gl" | "scene">,
) => {
  gl.localClippingEnabled = true;
  gl.domElement?.addEventListener("webglcontextrestored", () => {
    // Three recreates the renderer, but the lights still hold invalid targets.
    // The lost context already released them.
    scene.traverse(object => {
      if (isShadowLight(object)) {
        // eslint-disable-next-line no-null/no-null
        object.shadow.map = object.shadow.mapPass = null;
      }
    });
  });
  const previous: unknown[] = [];
  const lights: (DirectionalLight | SpotLight)[] = [];
  let index = 0;
  let dirty = false;
  const track = (value: unknown) => {
    if (previous[index] !== value) { dirty = true; }
    previous[index++] = value;
  };
  const trackPlane = (plane: Plane) => {
    track(plane.normal.x);
    track(plane.normal.y);
    track(plane.normal.z);
    track(plane.constant);
  };
  const trackMaterial = (material: Material) => {
    track(material);
    // Three increments version for each side of a transparent two-pass draw.
    const twoPass = material.transparent && material.side == DoubleSide
      && !material.forceSinglePass;
    track(twoPass ? undefined : material.version);
    track(material.alphaTest);
    track(material.visible);
    track(material.side);
    track(material.shadowSide);
    track(material.clipShadows);
    // Section planes can move without changing the material version.
    if (material.clipShadows) {
      track(material.clipIntersection);
      track(material.clippingPlanes?.length);
      material.clippingPlanes?.forEach(trackPlane);
    }
  };
  const visit = (object: Object3D) => {
    // Variance shadow maps include receivers in the depth pass.
    if (!object.castShadow && !object.receiveShadow) { return; }
    track(object);
    track(object.castShadow);
    track(object.receiveShadow);
    track(object.layers.mask);
    object.matrixWorld.elements.forEach(track);
    if (isShadowLight(object)) {
      lights.push(object);
      object.target.matrixWorld.elements.forEach(track);
      const { shadow } = object;
      shadow.camera.projectionMatrix.elements.forEach(track);
      track(shadow.radius);
      track(shadow.blurSamples);
      track(shadow.mapSize.width);
      track(shadow.mapSize.height);
      if (object instanceof SpotLight) {
        track(object.angle);
        track(object.distance);
      }
    } else if (object instanceof Mesh) {
      const { geometry, material }: Mesh = object;
      const { position } = geometry.attributes;
      track(geometry);
      track(position);
      track(position instanceof InterleavedBufferAttribute
        ? position.data.version
        : position?.version);
      track(geometry.index);
      track(geometry.index?.version);
      track(geometry.drawRange.start);
      track(geometry.drawRange.count);
      if (object instanceof InstancedMesh) {
        track(object.count);
        track(object.instanceMatrix);
        track(object.instanceMatrix.version);
      }
      Array.isArray(material)
        ? material.forEach(trackMaterial)
        : trackMaterial(material);
    }
  };
  const original = scene.onBeforeRender;
  scene.onBeforeRender = (...args) => {
    original.apply(scene, args);
    if (!gl.shadowMap.enabled) { previous.length = 0; return; }
    // The tool preview explicitly opts out of shadow updates.
    if (!gl.shadowMap.autoUpdate) { return; }
    // Outline depth and mask passes temporarily hide parts of the garden.
    // Keep the shadow maps and inputs from the complete scene.
    if (scene.overrideMaterial) {
      lights.forEach(({ shadow }) => { shadow.autoUpdate = false; });
      return;
    }
    index = 0;
    lights.length = 0;
    dirty = gl.shadowMap.needsUpdate;
    track(gl.shadowMap);
    track(gl.shadowMap.type);
    track(args[2].layers.mask);
    scene.traverseVisible(visit);
    if (previous.length != index) { dirty = true; }
    previous.length = index;
    lights.forEach(({ shadow }) => {
      shadow.autoUpdate = dirty || !shadow.map;
    });
  };
};
