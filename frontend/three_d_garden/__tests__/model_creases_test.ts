import {
  BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute,
} from "three";
import { modelCreases } from "../model_creases";

describe("modelCreases()", () => {
  it("draws the twelve sharp edges of a subdivided box", () => {
    const box = new BoxGeometry(1, 1, 1, 3, 3, 3);
    const edges = modelCreases(box, 25).getAttribute("position");
    expect(edges.count).toEqual(12 * 3 * 2);
    expect(modelCreases(box, 100).getAttribute("position").count).toEqual(0);
  });

  it("welds seams and keeps the open boundary of a flat surface", () => {
    const surface = new BufferGeometry().setAttribute("position",
      new Float32BufferAttribute([
        0, 0, 0, 1, 0, 0, 1, 1, 0,
        0, 0, 0.00001, 1, 1, 0, 0, 1, 0,
      ], 3));
    const edges = modelCreases(surface, 25).getAttribute("position");
    const corner = (i: number) => `${edges.getX(i)}${edges.getY(i)}`;
    const sides: string[] = [];
    for (let i = 0; i < edges.count; i += 2) {
      sides.push([corner(i), corner(i + 1)].sort().join("-"));
    }
    expect(sides.sort()).toEqual(["00-01", "00-10", "01-11", "10-11"]);
  });

  it("skips triangles that collapse when welded", () => {
    const surface = new BufferGeometry().setAttribute("position",
      new Float32BufferAttribute([0, 0, 0, 0, 0, 0.00001, 0, 1, 0], 3));
    expect(modelCreases(surface, 25).getAttribute("position").count).toEqual(0);
  });

  it("keeps distinct corners with the same spatial hash across seams", () => {
    const surface = new BufferGeometry().setAttribute("position",
      new Float32BufferAttribute([
        1, 1, 0, -1, -1, 0, 1, -1, 0,
        -1, -1, 0, 1, 1, 0, -1, 1, 0,
      ], 3));
    const edges = modelCreases(surface, 25).getAttribute("position");
    expect(edges.count).toEqual(8);
    for (let i = 0; i < edges.count; i += 2) {
      expect(edges.getX(i) == edges.getX(i + 1) ||
        edges.getY(i) == edges.getY(i + 1)).toBeTruthy();
    }
  });

  it("matches Three's crease and boundary order for shared edges", () => {
    const faces = new BufferGeometry().setAttribute("position",
      new Float32BufferAttribute([
        0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1,
      ], 3));
    // Two pairs of faces meet at the same edge in opposite order.
    faces.setIndex([0, 1, 2, 1, 0, 3, 1, 0, 4, 0, 1, 5]);
    const expected = new EdgesGeometry(faces, 25);
    expect(modelCreases(faces, 25).getAttribute("position").array)
      .toEqual(expected.getAttribute("position").array);
  });

  it("draws repeated edges once", () => {
    const triangle = new BufferGeometry().setAttribute("position",
      new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    triangle.setIndex([0, 1, 2, 0, 1, 2]);
    expect(modelCreases(triangle, 25).getAttribute("position").count).toEqual(6);
  });
});
