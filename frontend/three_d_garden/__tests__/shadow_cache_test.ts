import {
  BoxGeometry, DirectionalLight, DoubleSide, Group, InstancedMesh, InterleavedBuffer,
  InterleavedBufferAttribute, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene,
  Plane, SpotLight, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { setupGardenRenderer } from "../shadow_cache";

describe("setupGardenRenderer()", () => {
  const setup = () => {
    const gl = {
      domElement: document.createElement("canvas"),
      localClippingEnabled: false,
      shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false },
    } as WebGLRenderer;
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const sun = new DirectionalLight();
    const led = new SpotLight();
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    mesh.receiveShadow = sun.castShadow = led.castShadow = true;
    scene.add(sun, led, led.target, mesh, new Mesh());
    const original = jest.fn();
    scene.onBeforeRender = original;
    setupGardenRenderer({ gl, scene });
    const frame = () => {
      scene.updateMatrixWorld();
      scene.onBeforeRender(gl, scene, camera,
        mesh.geometry, mesh.material, new Group());
      return [sun.shadow.autoUpdate, led.shadow.autoUpdate];
    };
    frame();
    sun.shadow.map = new WebGLRenderTarget();
    led.shadow.map = new WebGLRenderTarget();
    return { gl, scene, frame, mesh, sun, led, camera, original };
  };

  it("reuses populated shadows when only the viewer moves", () => {
    const { gl, frame, sun, camera, original } = setup();
    expect(gl.localClippingEnabled).toBeTruthy();
    camera.position.x = 30;
    expect(frame()).toEqual([false, false]);
    expect(original).toHaveBeenCalledTimes(2);
    sun.shadow.map = new DirectionalLight().shadow.map;
    expect(frame()).toEqual([true, false]);
    camera.layers.enable(1);
    expect(frame()).toEqual([true, true]);
  });

  it("rebuilds shadow targets for visible and hidden lights on restore", () => {
    const { gl, frame, sun, led } = setup();
    led.visible = false;
    sun.shadow.mapPass = new WebGLRenderTarget();
    led.shadow.mapPass = new WebGLRenderTarget();
    gl.domElement.dispatchEvent(new Event("webglcontextrestored"));
    [sun, led].forEach(light => {
      expect(light.shadow.map).toBeNull();
      expect(light.shadow.mapPass).toBeNull();
    });
    led.visible = true;
    expect(frame()).toEqual([true, true]);
  });

  it("refreshes the garden for motion, lighting and visibility changes", () => {
    const { frame, mesh, led, sun } = setup();
    const check = (change: () => void) => {
      expect(frame()).toEqual([false, false]);
      change();
      expect(frame()).toEqual([true, true]);
    };
    check(() => mesh.position.z++);
    check(() => led.target.position.y++);
    check(() => led.angle *= 0.5);
    check(() => sun.shadow.radius++);
    check(() => sun.position.x++);
    check(() => mesh.geometry.attributes.position.needsUpdate = true);
    check(() => mesh.material.visible = false);
    check(() => mesh.visible = false);
  });

  it("reuses shadows for two-pass glazing until its cutout changes", () => {
    const { frame, mesh } = setup();
    mesh.material.transparent = true;
    mesh.material.side = DoubleSide;
    expect(frame()).toEqual([true, true]);
    mesh.material.needsUpdate = true;
    mesh.material.needsUpdate = true;
    expect(frame()).toEqual([false, false]);
    mesh.material.alphaTest = 0.5;
    expect(frame()).toEqual([true, true]);
  });

  it("uses the complete scene for shadows during outlines", () => {
    const { scene, mesh, frame } = setup();
    const original = scene.overrideMaterial;
    scene.overrideMaterial = new MeshBasicMaterial();
    mesh.visible = false;
    expect(frame()).toEqual([false, false]);
    mesh.visible = true;
    scene.overrideMaterial = original;
    expect(frame()).toEqual([false, false]);
    mesh.position.z++;
    expect(frame()).toEqual([true, true]);
  });

  it("includes instanced casters and interleaved buffers", () => {
    const { frame, scene, mesh } = setup();
    const caster = new InstancedMesh(mesh.geometry, [mesh.material], 2);
    caster.castShadow = true;
    scene.add(caster);
    const data = new InterleavedBuffer(new Float32Array(9), 3);
    mesh.geometry.setAttribute("position",
      new InterleavedBufferAttribute(data, 3, 0));
    expect(frame()).toEqual([true, true]);
    expect(frame()).toEqual([false, false]);
    caster.instanceMatrix.needsUpdate = true;
    expect(frame()).toEqual([true, true]);
    data.needsUpdate = true;
    expect(frame()).toEqual([true, true]);
  });

  it("updates clipped shadows when the cut or clipping mode changes", () => {
    const { frame, mesh } = setup();
    const refresh = () => {
      expect(frame()).toEqual([true, true]);
      expect(frame()).toEqual([false, false]);
    };
    mesh.material.clipShadows = true;
    refresh();
    const near = new Plane(new Vector3(1, 0, 0), 50);
    mesh.material.clippingPlanes = [near];
    refresh();
    near.constant = 100;
    refresh();
    near.normal.set(0, 1, 0);
    refresh();
    mesh.material.clippingPlanes = [near.clone()];
    expect(frame()).toEqual([false, false]);
    mesh.material.clippingPlanes.push(near.clone().negate());
    refresh();
    mesh.material.clippingPlanes[1].constant++;
    refresh();
    mesh.material.clipIntersection = true;
    refresh();
    mesh.material.clipShadows = false;
    refresh();
  });

  it("respects preview passes and refreshes when shadows resume", () => {
    const { frame, gl, mesh } = setup();
    expect(frame()).toEqual([false, false]);
    gl.shadowMap.autoUpdate = false;
    mesh.position.y++;
    expect(frame()).toEqual([false, false]);
    gl.shadowMap.autoUpdate = true;
    expect(frame()).toEqual([true, true]);
    expect(frame()).toEqual([false, false]);
    gl.shadowMap.enabled = false;
    expect(frame()).toEqual([false, false]);
    gl.shadowMap.enabled = true;
    expect(frame()).toEqual([true, true]);
    expect(frame()).toEqual([false, false]);
    gl.shadowMap.needsUpdate = true;
    expect(frame()).toEqual([true, true]);
  });
});
