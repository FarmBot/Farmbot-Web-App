import { BufferAttribute, Shape, Vector3 } from "three";
import { buildXAxisBeltPath, buildYAxisBeltPath } from "../../belts";
import { BeltPath } from "../../belt_path";
import { buildCableCarrierShape } from "../cable_carriers";
import {
  MutableBeltGeometry, MutableCarrierGeometry,
} from "../mutable_routing_geometry";

const values = (attribute: BufferAttribute) => [...attribute.array];

describe("mutable routing geometry", () => {
  it("updates a carrier without replacing its vertex buffer", () => {
    const initial = buildCableCarrierShape(1000, 100, 70);
    const geometry = new MutableCarrierGeometry(initial, 20);
    const position = geometry.getAttribute("position") as BufferAttribute;
    const before = values(position);

    geometry.update(buildCableCarrierShape(1000, 500, 70));

    expect(geometry.getAttribute("position")).toBe(position);
    expect(values(position)).not.toEqual(before);
    expect(values(position).every(Number.isFinite)).toBeTruthy();
    geometry.dispose();
  });

  it("updates a belt without replacing its high-resolution buffer", () => {
    const geometry = new MutableBeltGeometry(
      buildXAxisBeltPath("v1.9", 500, 2987, 300),
    );
    const position = geometry.getAttribute("position") as BufferAttribute;
    const before = values(position);

    geometry.update(buildXAxisBeltPath("v1.9", 500, 2987, 1300));

    expect(geometry.getAttribute("position")).toBe(position);
    expect(position.count).toBeGreaterThan(500);
    expect(values(position)).not.toEqual(before);
    expect(values(position).every(Number.isFinite)).toBeTruthy();
    geometry.dispose();
  });

  it.each([
    ["x", "v1.8"], ["x", "v1.9"], ["y", "v1.8"], ["y", "v1.9"],
  ] as const)("keeps the %s belt on its %s pulley path", (axis, kit) => {
    const route = (at: number) => axis == "x"
      ? buildXAxisBeltPath(kit, 500, 6117, at)
      : buildYAxisBeltPath(kit, 3000, 2730, at);
    const belt = new MutableBeltGeometry(route(200));
    const positions = belt.modelEdgeGeometry.getAttribute("position");
    const point = new Vector3();
    const target = new Vector3();
    const rest = jest.fn(() => route(0));
    for (const at of [axis == "x" ? 5850 : 2730, 123.75, 0]) {
      belt.slide(axis, at, axis == "y" && kit == "v1.9", rest);
      const path = new MutableBeltGeometry(route(at));
      const expected = path.getAttribute("position");
      let error = 0;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        target.fromBufferAttribute(expected, i);
        error = Math.max(error, point.distanceTo(target),
          belt.boundingSphere!.distanceToPoint(point));
      }
      expect(error).toBeLessThan(0.001);
      path.dispose();
    }
    expect(rest).toHaveBeenCalledTimes(1);
    belt.dispose();
  });

  it("aligns belt outline vertices with the surface and end caps", () => {
    const route = (end: number) => new BeltPath().start(0, 0, 10).end(end, 0, 10);
    const belt = new MutableBeltGeometry(route(10));
    belt.update(route(20));

    const position = belt.getAttribute("position");
    const index = belt.modelEdgeGeometry.getIndex();
    const vertex = (i: number) =>
      [position.getX(i), position.getY(i), position.getZ(i)];
    expect(belt.modelEdgeGeometry.getAttribute("position")).toBe(position);
    expect(index?.count).toEqual(24);
    expect([index?.getX(8), index?.getX(9)]).toEqual([6, 7]);
    expect(vertex(6)).toEqual([0, 2.5, 10.75]);
    expect(vertex(7)).toEqual([20, 2.5, 10.75]);
    expect(vertex(0)).toEqual(vertex(6));
    expect(vertex(30)).toEqual(vertex(7));
    belt.dispose();
  });

  it("rebuilds carrier geometry when its topology changes", () => {
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.lineTo(10, 0);
    shape.lineTo(10, 10);
    shape.closePath();
    const carrier = new MutableCarrierGeometry(shape, 5);
    const position = carrier.getAttribute("position");
    const changedShape = shape.clone();
    changedShape.lineTo(0, 5);
    carrier.update(changedShape);
    const updated = carrier.getAttribute("position");
    expect(updated).not.toBe(position);
    expect(carrier.getAttribute("normal").count).toBe(updated.count);
    expect(carrier.modelEdgeGeometry.getAttribute("position")).toBe(updated);
    carrier.dispose();
  });

  it("rejects belt topology changes", () => {
    const belt = new MutableBeltGeometry(
      buildXAxisBeltPath("v1.9", 500, 2987, 300),
    );
    const changedBelt = new BeltPath()
      .start(0, 0, 0)
      .pulley(100, 0, 0, 20, -1)
      .end(200, 0, 0);
    expect(() => belt.update(changedBelt)).toThrow("topology changed");
    belt.dispose();
  });
});
