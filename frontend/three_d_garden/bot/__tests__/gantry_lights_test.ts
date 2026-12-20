import { RootState, useThree } from "@react-three/fiber";
import { range } from "lodash";
import {
  AmbientLight, BackSide, DirectionalLight, FrontSide, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshDepthMaterial, PlaneGeometry, Scene,
  SpotLight, Texture, WebGLRenderTarget,
} from "three";
import { prepareGantryLightBatch } from "../gantry_lights";

describe("prepareGantryLightBatch()", () => {
  it("prepares XL lighting in batches without changing the garden", () => {
    const state = (useThree as jest.Mock)() as RootState;
    const { scene, camera, gl } = state;
    const ambient = new AmbientLight();
    const hidden = new AmbientLight();
    hidden.visible = false;
    const meshes = range(40).map(() => new Mesh());
    scene.add(ambient, hidden, ...meshes);

    const depth = new MeshDepthMaterial();
    expect(prepareGantryLightBatch(state, 3000, 0, depth)).toBeTruthy();
    const calls = (gl.compile as jest.Mock).mock.calls;
    const [batch, , lit] = calls[0];
    expect(lit).toBeInstanceOf(Scene);
    expect(lit.children).toContain(ambient);
    expect(lit.children).not.toContain(hidden);
    const leds = (lit as Scene).children.filter(o => o instanceof SpotLight);
    expect(leds).toHaveLength(10);
    expect(leds.filter(o => o.castShadow)).toHaveLength(4);
    expect(gl.compile).toHaveBeenLastCalledWith(batch, camera, scene);

    expect(prepareGantryLightBatch(state, 3000, 1, depth)).toBeFalsy();
    const [next] = calls[2];
    expect([...batch.children, ...next.children]).toEqual(meshes);
    expect(scene.children).toEqual([ambient, hidden, ...meshes]);
    expect(meshes.every(mesh => mesh.parent === scene)).toBeTruthy();
    expect(ambient.parent).toBe(scene);
  });

  it.each([0, 30000])("skips speculative lighting for width %s", width => {
    const state = (useThree as jest.Mock)() as RootState;
    const depth = new MeshDepthMaterial();
    expect(prepareGantryLightBatch(state, width, 0, depth)).toBeFalsy();
    expect(state.gl.compile).not.toHaveBeenCalled();
  });

  const shadowScene = () => {
    const state = (useThree as jest.Mock)() as RootState;
    const sun = new DirectionalLight();
    const target = new WebGLRenderTarget();
    sun.shadow.map = target;
    const surface = new MeshBasicMaterial({ map: new Texture() });
    surface.shadowSide = BackSide;
    const mesh = new Mesh(new PlaneGeometry(), [surface, surface]);
    mesh.receiveShadow = true;
    const instances = new InstancedMesh(mesh.geometry, new MeshBasicMaterial(), 2);
    instances.castShadow = true;
    state.scene.add(sun, mesh, instances, new Mesh());
    state.gl.getRenderTarget = jest.fn();
    state.gl.setRenderTarget = jest.fn();
    return { state, target, depth: new MeshDepthMaterial() };
  };

  it("prepares each garden batch offscreen and restores the canvas", () => {
    const { state, target, depth } = shadowScene();
    const { gl, camera, scene } = state;
    range(36).forEach(() => scene.add(new Mesh()));
    const targets: unknown[] = [];
    (gl.compile as jest.Mock).mockImplementation((batch, view, lighting) => {
      if (lighting === scene) {
        expect(view).toBe(camera);
        expect(batch.children.length).toBeGreaterThan(0);
        const calls = (gl.setRenderTarget as jest.Mock).mock.calls;
        targets.push(calls[calls.length - 1][0]);
      }
    });
    prepareGantryLightBatch(state, 1500, 0, depth);
    prepareGantryLightBatch(state, 1500, 1, depth);
    // eslint-disable-next-line no-null/no-null
    expect(targets).toEqual([target, null, target, null]);
  });

  it("compiles each shadow variant once and releases the texture", () => {
    const { state, target, depth } = shadowScene();
    const variants: unknown[] = [];
    (state.gl.compile as jest.Mock).mockImplementation((object: Mesh) => {
      if (object.material == depth) {
        variants.push([object instanceof InstancedMesh, depth.side, !!depth.map]);
      }
    });
    prepareGantryLightBatch(state, 1500, 0, depth);
    expect(variants).toEqual([[false, BackSide, true], [true, FrontSide, false]]);
    expect(depth.map).toBeNull();
    expect(state.gl.setRenderTarget).toHaveBeenNthCalledWith(1, target);
    // eslint-disable-next-line no-null/no-null
    expect(state.gl.setRenderTarget).toHaveBeenLastCalledWith(null);
  });

  it("restores the default target even when shader preparation fails", () => {
    const { state, depth } = shadowScene();
    (state.gl.compile as jest.Mock).mockImplementation((object: Mesh) => {
      if (object.material == depth) { throw new Error("shader failed"); }
    });
    expect(() => prepareGantryLightBatch(state, 1500, 0, depth))
      .toThrow("shader failed");
    expect(depth.map).toBeNull();
    // eslint-disable-next-line no-null/no-null
    expect(state.gl.setRenderTarget).toHaveBeenLastCalledWith(null);
  });

  it("leaves an active render target alone", () => {
    const { state, target, depth } = shadowScene();
    state.gl.getRenderTarget = () => target;
    prepareGantryLightBatch(state, 1500, 0, depth);
    expect(state.gl.setRenderTarget).not.toHaveBeenCalled();
  });
});
