import {
  cloneDeep, isUndefined, max, round, sum,
} from "lodash";
import { Curve } from "farmbot/dist/resources/api_resources";
import { error } from "../toast/toast";
import { t } from "../i18next_wrapper";

export const MAX_CURVE_DAY = 200;

const dataMaxDay = (data: Curve["data"]): number =>
  max(Object.keys(data).map(key => parseInt(key))) || 1;

/** Return the maximum day in curve data. */
export const maxDay = (data: Curve["data"]): number =>
  Math.min(dataMaxDay(data), MAX_CURVE_DAY);

/** Return the maximum value in curve data. */
export const maxValue = (data: Curve["data"]): number =>
  max(Object.values(data).map(value => value)) || 0;

/** Return the sum of curve data mL values in L up to the specified day. */
export const curveSum = (data: Curve["data"], day?: string | number): number =>
  round(sum(Object.entries(populatedData(data))
    .filter(([key, _val]) => parseInt(key) <= parseInt("" + (day || maxDay(data))))
    .map(([_key, val]) => val)) / 1000, 2);

/** Check if curve data includes a value for the specified day. */
export const inData = (data: Curve["data"], day: string | number) =>
  Object.prototype.hasOwnProperty.call(data, day);

/** Check if the maximum number of control points has been reached. */
export const dataFull = (data: Curve["data"]) => Object.values(data).length > 9;

/** Add or remove sparse values from curve data. */
export const addOrRemoveItem =
  (data: Curve["data"], day: string | number, value: number): Curve["data"] => {
    const dataCopy = cloneDeep(data);
    if (inData(data, day)) {
      delete dataCopy[parseInt("" + day)];
    } else {
      if (dataFull(dataCopy)) {
        error(t("Curve already has the maximum number of control points."));
        return dataCopy;
      }
      dataCopy[parseInt("" + day)] = value;
    }
    return dataCopy;
  };

const sortedDays = (data: Curve["data"]) =>
  Object.keys(data).map(Number).sort((a, b) => a - b);

/** Generate full curve with interpolated values for each day from sparse data. */
export const populatedData =
  (data: Curve["data"], exact = false): Curve["data"] => {
    const fullData: Curve["data"] = {};
    const days = sortedDays(data);
    const end = maxDay(data);
    for (let day = 1; day <= end; day++) {
      fullData[day] = interpolateDay(data, day, exact, days);
    }
    return fullData;
  };

/** Use linear interpolation to generate a curve value for the specified day. */
export const interpolateDay = (
  data: Curve["data"], day: string | number, exact: boolean, days = sortedDays(data),
): number => {
  const key = Number(day);
  if (inData(data, key)) { return data[key]; }
  const index = days.findIndex(d => d > key);
  if (index < 0) { return data[days[days.length - 1]] ?? 0; }
  if (index == 0) { return data[days[0]]; }
  const next = days[index];
  const prev = days[index - 1];
  const value = (data[prev] * (next - key) + data[next] * (key - prev))
    / (next - prev);
  return exact ? value : round(value);
};

/** Scale data to the provided new maximum values. */
export const scaleData = (
  data: Curve["data"], dayInput: number, valueInput: number, startAt1 = false,
): Curve["data"] => {
  const dayScale = dayInput / dataMaxDay(data);
  const valueScale = valueInput / (maxValue(data) || 1);
  const newData: Curve["data"] = {};
  Object.entries(data).map(([key, val]) => {
    const newDay = key == "1" ? 1 : round(parseInt(key) * dayScale);
    const newValue = key == "1" && startAt1 ? 1 : round(val * valueScale);
    newData[newDay] = newValue;
  });
  if (Object.values(data).length < 2 && dayInput > 1
    && !isUndefined(newData[1])) {
    newData[dayInput] = newData[1];
  }
  return newData;
};
