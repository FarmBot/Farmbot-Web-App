import {
  TaggedFarmwareEnv,
  TaggedGenericPointer, TaggedPoint, TaggedSensorReading, Xyz,
} from "farmbot";
import { AxisNumberProperty } from "../../interfaces";
import { isUndefined, range, round } from "lodash";
import { selectMostRecentPoints } from "../../../recent_points";

export type GetColor = (z: number) => { rgb: string, a: number };

export enum InterpolationKey {
  data = "interpolationData",
  hash = "interpolationHash",
  opts = "interpolationOpts",
}

enum MoistureInterpolationKey {
  data = "interpolationDataMoisture",
  hash = "interpolationHashMoisture",
}

export type InterpolationData = Record<Xyz, number>[];

export const getInterpolationData =
  (kind: "Point" | "SensorReading"): InterpolationData =>
    JSON.parse(localStorage.getItem((kind == "SensorReading"
      ? MoistureInterpolationKey
      : InterpolationKey).data) || "[]");

export interface InterpolationOptions {
  stepSize: number;
  useNearest: boolean;
  power: number;
}

export const DEFAULT_INTERPOLATION_OPTIONS: InterpolationOptions = {
  stepSize: 50,
  useNearest: false,
  power: 4,
};

export enum InterpolationOption {
  stepSize = "interpolation_step_size",
  power = "interpolation_power",
  useNearest = "interpolation_use_nearest",
}

const getOptionValue = (farmwareEnvs: TaggedFarmwareEnv[]) =>
  (key: string, defaultValue: number) => {
    const envValue = farmwareEnvs.filter(farmwareEnv =>
      farmwareEnv.body.key == key)[0]?.body.value;
    return parseInt(envValue ? ("" + envValue) : ("" + defaultValue));
  };

export const fetchInterpolationOptions =
  (farmwareEnvs: TaggedFarmwareEnv[]): InterpolationOptions => {
    const getValue = getOptionValue(farmwareEnvs);
    const options: InterpolationOptions = {
      stepSize: getValue(InterpolationOption.stepSize,
        DEFAULT_INTERPOLATION_OPTIONS.stepSize),
      useNearest: getValue(InterpolationOption.useNearest, 0) == 1,
      power: getValue(InterpolationOption.power,
        DEFAULT_INTERPOLATION_OPTIONS.power),
    };
    return options;
  };

export interface GetZAtLocationProps {
  x: number | undefined;
  y: number | undefined;
  farmwareEnvs: TaggedFarmwareEnv[] | undefined;
  points: TaggedGenericPointer[] | undefined;
}

export const getZAtLocation =
  (props: GetZAtLocationProps) => {
    const { x, y, farmwareEnvs, points } = props;
    if (isUndefined(x) || isUndefined(y)
      || isUndefined(farmwareEnvs) || isUndefined(points)) { return; }
    const options = fetchInterpolationOptions(farmwareEnvs);
    const interpolationPoints = selectMostRecentPoints(points);
    return interpolatedZ({ x, y }, interpolationPoints, options);
  };

interface GenerateInterpolationMapDataProps {
  kind: "Point" | "SensorReading";
  points: (TaggedGenericPointer | TaggedSensorReading)[];
  gridSize: AxisNumberProperty;
  getColor: GetColor;
  options: InterpolationOptions;
}

// Store x, y and value together for the inner loop over every grid cell.
const packPoints =
  (points: (TaggedPoint | TaggedSensorReading)[]) => {
    const values = new Float64Array(points.length * 3);
    let i = 0;
    for (const point of points) {
      const { x, y } = point.body;
      if (isUndefined(x) || isUndefined(y)) { continue; }
      values[i++] = x;
      values[i++] = y;
      values[i++] = point.kind == "SensorReading" ? point.body.value : point.body.z;
    }
    return values.subarray(0, i);
  };

const getInterpolationPointHash =
  (point: TaggedGenericPointer | TaggedSensorReading) => [
    point.uuid,
    point.body.x,
    point.body.y,
    point.kind == "SensorReading" ? point.body.value : point.body.z,
  ];

export const generateData = (props: GenerateInterpolationMapDataProps) => {
  const points = selectMostRecentPoints(props.points);
  const { gridSize } = props;
  const { stepSize } = props.options;
  const hash = [
    JSON.stringify(points.map(getInterpolationPointHash)),
    JSON.stringify(gridSize),
    JSON.stringify(props.options),
  ].join("");
  const Key = props.kind == "SensorReading"
    ? MoistureInterpolationKey
    : InterpolationKey;
  if (localStorage.getItem(Key.hash) == hash) {
    return getInterpolationData(props.kind);
  }
  const data: InterpolationData = [];
  const packed = packPoints(points);
  range(0, gridSize.x, stepSize).map(x =>
    range(0, gridSize.y, stepSize).map(y => {
      const z = interpolatePacked({ x, y }, packed, props.options);
      if (!isUndefined(z) && Number.isFinite(z)) { data.push({ x, y, z }); }
    }));
  localStorage.setItem(Key.data, JSON.stringify(data));
  localStorage.setItem(Key.hash, hash);
  return data;
};

export const interpolatedZ = (
  position: { x: number, y: number },
  points: (TaggedPoint | TaggedSensorReading)[],
  options: InterpolationOptions,
) =>
  interpolatePacked(position, packPoints(points), options);

const interpolatePacked = (
  position: { x: number, y: number },
  points: Float64Array,
  options: InterpolationOptions,
) => {
  const { useNearest, power } = options;
  if (!points.length) { return; }
  if (useNearest) {
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const dx = position.x - points[i];
      const dy = position.y - points[i + 1];
      const distance = dx * dx + dy * dy;
      if (distance < best) {
        nearest = i;
        best = distance;
      }
    }
    return points[nearest + 2];
  }
  // Use direct multiplication for the selectable weights, 2 through 32.
  const integerPower = Number.isInteger(power) && power >= 2 && power <= 32;
  const odd = power % 2;
  let weightedValueSum = 0;
  let weightSum = 0;
  for (let i = 0; i < points.length; i += 3) {
    const dx = position.x - points[i];
    const dy = position.y - points[i + 1];
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared == 0) { return points[i + 2]; }
    let denominator = distanceSquared;
    if (power == 4) {
      denominator *= distanceSquared;
    } else if (integerPower) {
      if (odd) { denominator *= Math.sqrt(distanceSquared); }
      for (let n = 4; n <= power; n += 2) { denominator *= distanceSquared; }
    } else {
      denominator = distanceSquared ** (power / 2);
    }
    const weight = 1 / denominator;
    weightedValueSum += weight * points[i + 2];
    weightSum += weight;
  }
  return round(weightedValueSum / weightSum, 2);
};
