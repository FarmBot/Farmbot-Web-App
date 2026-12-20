import { selectPointsByCriteria, pointsSelectedByGroup } from "..";
import {
  fakePoint, fakePlant, fakePointGroup,
} from "../../../__test_support__/fake_state/resources";
import moment from "moment";
import { PointGroupCriteria } from "../interfaces";
import { cloneDeep } from "lodash";

describe("selectPointsByCriteria()", () => {
  const fakeCriteria = (): PointGroupCriteria => cloneDeep({
    day: { op: "<", days_ago: 0 },
    number_eq: {},
    number_gt: {},
    number_lt: {},
    string_eq: {},
  });

  it("selects no automatic members for a manual group", () => {
    expect(selectPointsByCriteria(undefined, [fakePlant()])).toEqual([]);
  });

  it("requires all populated criteria and respects strict boundaries", () => {
    const criteria = fakeCriteria();
    criteria.day = { days_ago: 1, op: ">" };
    criteria.string_eq = { pointer_type: ["Plant"], "meta.color": ["red"] };
    criteria.number_gt = { x: 100 };
    criteria.number_lt = { y: 400 };
    const plant = fakePlant();
    plant.body.x = 101;
    plant.body.meta.color = "red";
    plant.body.planted_at = "2020-02-18T20:00:00.000Z";
    const onEdge = cloneDeep(plant);
    onEdge.body.y = 400;
    const tooYoung = cloneDeep(plant);
    tooYoung.body.planted_at = "2020-02-19T20:00:00.000Z";
    const now = moment("2020-02-20T20:00:00.000Z");
    const matches = selectPointsByCriteria(criteria,
      [tooYoung, plant, onEdge], now);
    expect(matches).toEqual([plant]);
    expect(now.toISOString()).toEqual("2020-02-20T20:00:00.000Z");
  });

  it("rejects unknown categories and mixed full and empty equality fields", () => {
    const criteria = fakeCriteria();
    const point = fakePoint();
    const unknown = { ...criteria, unknown: {} };
    expect(selectPointsByCriteria(unknown, [point])).toEqual([]);
    criteria.number_eq = { x: [point.body.x], y: [] };
    expect(selectPointsByCriteria(criteria, [point])).toEqual([]);
  });

  it("matches color", () => {
    const criteria = fakeCriteria();
    criteria.number_eq = { x: [], y: undefined, z: [] };
    criteria.string_eq = { "meta.color": ["red", "blue"] };
    const matchingPoint = fakePoint();
    matchingPoint.body.meta.color = "red";
    const otherPoint = fakePoint();
    otherPoint.body.meta = {};
    const allPoints = [matchingPoint, otherPoint];
    const result = selectPointsByCriteria(criteria, allPoints);
    expect(result).toEqual([matchingPoint]);
  });

  it("matches positions: equal", () => {
    const criteria = fakeCriteria();
    criteria.string_eq = { "meta.color": [] };
    criteria.number_eq = { x: [0, 1], y: [100] };
    const matchingPoint1 = fakePoint();
    matchingPoint1.body.x = 0;
    matchingPoint1.body.y = 100;
    const matchingPoint2 = fakePoint();
    matchingPoint2.body.x = 1;
    matchingPoint2.body.y = 100;
    const otherPoint = fakePoint();
    otherPoint.body.x = 2;
    otherPoint.body.y = 100;
    const allPoints = [matchingPoint1, matchingPoint2, otherPoint];
    const result = selectPointsByCriteria(criteria, allPoints);
    expect(result).toEqual([matchingPoint1, matchingPoint2]);
  });

  it("matches positions: gt/lt", () => {
    const criteria = fakeCriteria();
    criteria.string_eq = {};
    criteria.number_gt = { x: 100 };
    criteria.number_lt = { x: 500 };
    const matchingPoint = fakePoint();
    matchingPoint.body.x = 200;
    const otherPoint = fakePoint();
    otherPoint.body.x = 0;
    const allPoints = [matchingPoint, otherPoint];
    const result = selectPointsByCriteria(criteria, allPoints);
    expect(result).toEqual([matchingPoint]);
  });

  it("checks age to the millisecond across time zones", () => {
    const criteria = fakeCriteria();
    const plant = fakePlant();
    plant.body.planted_at = "2026-06-07T12:00:00-04:00";
    const newer = fakePoint();
    newer.body.created_at = "2026-06-07T16:00:00.001Z";
    const older = fakePoint();
    older.body.created_at = "2026-06-07T15:59:59.999Z";
    const points = [plant, newer, older];
    const now = moment.utc("2026-06-14T16:00:00Z");
    criteria.day = { days_ago: 7, op: "<" };
    expect(selectPointsByCriteria(criteria, points, now)).toEqual([newer]);
    criteria.day.op = ">";
    expect(selectPointsByCriteria(criteria, points, now)).toEqual([older]);
  });

  it("matches age greater than 1 day old", () => {
    const criteria = fakeCriteria();
    criteria.string_eq = {};
    criteria.day = { days_ago: 1, op: ">" };
    const matchingPoint = fakePoint();
    matchingPoint.body.created_at = "2020-01-20T20:00:00.000Z";
    const otherPoint = fakePoint();
    otherPoint.body.created_at = "2020-02-20T20:00:00.000Z";
    const allPoints = [matchingPoint, otherPoint];
    const now = moment("2020-02-20T20:00:00.000Z");
    const result = selectPointsByCriteria(criteria, allPoints, now);
    expect(result).toEqual([matchingPoint]);
  });

  it("matches age less than 1 day old", () => {
    const criteria = fakeCriteria();
    criteria.string_eq = {};
    criteria.day = { days_ago: 1, op: "<" };
    const matchingPoint = fakePoint();
    matchingPoint.body.created_at = "2020-02-20T20:00:00.000Z";
    const otherPoint = fakePoint();
    otherPoint.body.created_at = "2020-01-20T20:00:00.000Z";
    const allPoints = [matchingPoint, otherPoint];
    const now = moment("2020-02-20T20:00:00.000Z");
    const result = selectPointsByCriteria(criteria, allPoints, now);
    expect(result).toEqual([matchingPoint]);
  });

  it("matches planted date less than 1 day old", () => {
    const criteria = fakeCriteria();
    criteria.day = { days_ago: 1, op: "<" };
    const matchingPoint = fakePlant();
    matchingPoint.body.planted_at = "2020-02-20T20:00:00.000Z";
    matchingPoint.body.created_at = "2020-01-20T20:00:00.000Z";
    const otherPoint = fakePlant();
    otherPoint.body.planted_at = "2020-01-20T20:00:00.000Z";
    otherPoint.body.created_at = "2020-01-20T20:00:00.000Z";
    const allPoints = [matchingPoint, otherPoint];
    const now = moment("2020-02-20T20:00:00.000Z");
    const result = selectPointsByCriteria(criteria, allPoints, now);
    expect(result).toEqual([matchingPoint]);
  });

  it("doesn't match plant without planted date", () => {
    const criteria = fakeCriteria();
    criteria.day = { days_ago: 1, op: "<" };
    const otherPoint = fakePlant();
    otherPoint.body.planted_at = undefined;
    otherPoint.body.created_at = "2020-01-20T20:00:00.000Z";
    const allPoints = [otherPoint];
    const now = moment("2020-02-20T20:00:00.000Z");
    const result = selectPointsByCriteria(criteria, allPoints, now);
    expect(result).toEqual([]);
  });
});

describe("pointsSelectedByGroup()", () => {
  it("lists manual members first and includes each matching point once", () => {
    const group = fakePointGroup();
    const plant = fakePlant();
    const point = fakePoint();
    const otherPlant = fakePlant();
    plant.body.id = 101;
    point.body.id = 102;
    otherPlant.body.id = 103;
    group.body.point_ids = [101, 102, 101, 999];
    group.body.criteria.string_eq = { pointer_type: ["Plant"] };
    expect(pointsSelectedByGroup(group, [otherPlant, point, plant]))
      .toEqual([point, plant, otherPlant]);
  });

  it("lists each match once for a criteria-only group", () => {
    const group = fakePointGroup();
    group.body.point_ids = [];
    group.body.criteria.string_eq = { "meta.color": ["red"] };
    const point = fakePoint();
    point.body.meta.color = "red";
    const other = fakePoint();
    other.body.meta.color = "blue";
    expect(pointsSelectedByGroup(group, [point, other, point])).toEqual([point]);
  });

  it("returns group points", () => {
    const group = fakePointGroup();
    group.body.point_ids = [1];
    group.body.criteria.number_eq = { x: [123] };
    const selectedPoint1 = fakePoint();
    selectedPoint1.body.id = 1;
    const selectedPoint2 = fakePoint();
    selectedPoint2.body.id = 2;
    selectedPoint2.body.x = 123;
    const otherPoint = fakePoint();
    otherPoint.body.id = 0;
    const allPoints = [selectedPoint1, selectedPoint2, otherPoint];
    const result = pointsSelectedByGroup(group, allPoints);
    expect(result).toEqual([selectedPoint1, selectedPoint2]);
  });
});
