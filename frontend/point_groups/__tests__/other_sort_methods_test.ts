import {
  fakePlant, fakeSensorReading,
} from "../../__test_support__/fake_state/resources";
import { distance, findNearest, nn } from "../other_sort_methods";

describe("distance()", () => {
  it("calculates distance", () => {
    expect(distance({ x: 0, y: 0 }, { x: 1, y: 0 })).toEqual(1);
  });
});

describe("findNearest()", () => {
  it("takes the first equally near point and ignores incomplete readings", () => {
    const from = { x: 100, y: 100 };
    const left = fakePlant();
    const right = fakePlant();
    Object.assign(left.body, { x: 90, y: 100 });
    Object.assign(right.body, { x: 110, y: 100 });
    const missingX = fakeSensorReading();
    const missingY = fakeSensorReading();
    missingX.body.x = undefined;
    missingY.body.y = undefined;
    expect(findNearest(from, [missingX, right, left, missingY])).toBe(right);
    expect(findNearest(from, [left, right])).toBe(left);
    expect(findNearest(from, [missingX, missingY])).toBeUndefined();
  });
});

describe("nn()", () => {
  it("visits each reachable point once in travel order", () => {
    const first = fakePlant();
    const last = fakePlant();
    const incomplete = fakePlant();
    Object.assign(first.body, { x: 20, y: 0 });
    Object.assign(last.body, { x: 200, y: 0 });
    Object.assign(incomplete.body, { y: undefined });
    const points = [last, first, incomplete, first];
    expect(nn(points)).toEqual([first, last]);
    expect(points).toEqual([last, first, incomplete, first]);
  });
});
