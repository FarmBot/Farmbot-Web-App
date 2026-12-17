import {
  Color, InstancedMesh, Matrix4, OrthographicCamera, PerspectiveCamera,
  Vector3,
} from "three";
import { createSpreadLod, spreadLevel } from "../spread_lod";

describe("spread detail", () => {
  const setup = () => {
    const lod = createSpreadLod();
    lod.levels.forEach(({ ref }) => {
      ref.current = new InstancedMesh(undefined, undefined, 10);
    });
    return lod;
  };

  it("uses a lower exit threshold to keep the current level stable", () => {
    expect([13, 14, 44, 128].map(size => spreadLevel(size)))
      .toEqual([0, 1, 2, 3]);
    expect(spreadLevel(120, 3)).toEqual(3);
    expect(spreadLevel(110, 3)).toEqual(2);
    expect(spreadLevel(120, 2)).toEqual(2);
  });

  it("batches by projected size, preserving each source index", () => {
    const camera = new PerspectiveCamera(90, 1);
    const lod = setup();
    expect(lod.begin(camera, 800, true)).toBe(true);
    [100, 10, 40, 5, 38].forEach((depth, index) => {
      const position = new Vector3(0, 0, -depth);
      const mesh = lod.add(index, position, 1)!;
      mesh.setMatrixAt(mesh.count, new Matrix4().setPosition(position));
      mesh.setColorAt(mesh.count++, new Color("red"));
    });
    lod.finish();
    expect(lod.levels.map(level => level.indices))
      .toEqual([[0], [2, 4], [1], [3]]);
    const batch = lod.levels[1].ref.current!;
    expect(batch.count).toEqual(2);
    expect(batch.instanceMatrix.version).toEqual(1);
    expect(batch.instanceColor?.version).toEqual(1);
    camera.position.z += 2e-10;
    expect(lod.begin(camera, 800, false)).toBe(false);
    expect(batch.count).toEqual(2);

    camera.position.z = 200;
    expect(lod.begin(camera, 800, false)).toBe(true);
    expect(batch.count).toEqual(0);
    expect(lod.add(2, new Vector3(0, 0, -40), 1))
      .toBe(lod.levels[0].ref.current);
    lod.finish();
  });

  it("responds to viewport size, projection, scale and data changes", () => {
    const camera = new OrthographicCamera(-10, 10, 10, -10);
    const lod = setup();
    const position = new Vector3(0, 0, -100);
    expect(lod.begin(camera, 200, false)).toBe(true);
    expect(lod.add(0, position, 1)).toBe(lod.levels[1].ref.current);
    expect(lod.begin(camera, 600, false)).toBe(true);
    expect(lod.add(0, position, 1)).toBe(lod.levels[2].ref.current);
    camera.zoom = 3;
    camera.updateProjectionMatrix();
    expect(lod.begin(camera, 600, false)).toBe(true);
    expect(lod.add(0, position, 1)).toBe(lod.levels[3].ref.current);
    lod.levels[0].ref.current!.scale.setScalar(0.1);
    expect(lod.begin(camera, 600, false)).toBe(true);
    expect(lod.add(0, position, 1)).toBe(lod.levels[1].ref.current);
    expect(lod.begin(camera, 600, true)).toBe(true);
    expect(lod.add(0, position, 0.5)).toBe(lod.levels[0].ref.current);
  });

  it("keeps detail at the camera plane and minimizes unseen spheres", () => {
    const camera = new PerspectiveCamera(90, 1);
    const lod = setup();
    lod.begin(camera, 800, true);
    expect(lod.add(0, new Vector3(0, 0, 0.5), 1))
      .toBe(lod.levels[3].ref.current);
    expect(lod.add(1, new Vector3(0, 0, 2), 1))
      .toBe(lod.levels[0].ref.current);
  });

  it("waits for the first batch to mount", () => {
    const lod = createSpreadLod();
    expect(lod.begin(new PerspectiveCamera(), 600, true)).toBe(false);
  });
});
