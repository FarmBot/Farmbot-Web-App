import {
  fakeSensorReading, fakeSensor,
} from "../../../__test_support__/fake_state/resources";
import { filterSensorReadings } from "../filter_readings";
import { SensorReadingsState } from "../interfaces";
import moment from "moment";
import { BotPosition } from "../../../devices/interfaces";

describe("filterSensorReadings()", () => {
  const createDatedReading = (timestamps: string[]) =>
    timestamps.map(timestamp => {
      const sr = fakeSensorReading();
      sr.body.read_at = timestamp;
      return sr;
    });

  const defaultReadAt = "2018-01-10T20:00:00.000Z";

  const createPinnedReading = (pins: number[]) =>
    pins.map(pin => {
      const sr = fakeSensorReading();
      sr.body.pin = pin;
      sr.body.read_at = defaultReadAt;
      return sr;
    });

  const createLocatedReading = (locations: BotPosition[]) =>
    locations.map(xyzLocation => {
      const sr = fakeSensorReading();
      sr.body.x = xyzLocation.x;
      sr.body.y = xyzLocation.y;
      sr.body.z = xyzLocation.z;
      sr.body.read_at = defaultReadAt;
      return sr;
    });

  const sensorReadingsState = (): SensorReadingsState => ({
    sensor: undefined,
    timePeriod: 3600 * 24 * 7,
    endDate: 1515715140,
    xyzLocation: undefined,
    showPreviousPeriod: false,
    deviation: 0,
    hovered: undefined,
    addReadingMenuOpen: false,
  });

  it("includes the start and excludes the end of a day across offsets", () => {
    const state = sensorReadingsState();
    state.timePeriod = 86400;
    state.endDate = Date.parse("2018-01-10T00:00:00Z") / 1000;
    const readings = createDatedReading([
      "2018-01-09T19:00:00.000-05:00",
      "2018-01-10T23:59:59.999Z",
      "2018-01-11T01:00:00.000+01:00",
    ]);
    expect(filterSensorReadings(readings, state)("current"))
      .toEqual(readings.slice(0, 2));
  });

  it("filters by date", () => {
    const expected = "2018-01-10T20:00:00.000Z";
    const timestamps = [expected, "2018-01-12T20:00:00.000Z"];
    const filters = sensorReadingsState();
    filters.endDate = moment(expected).unix() + 1;
    const result = filterSensorReadings(
      createDatedReading(timestamps), filters)("current");
    expect(result.length).toEqual(1);
    expect(result[0].body.read_at).toEqual(expected);
  });

  it("returns previous period readings", () => {
    const expected = "2018-01-02T20:00:00.000Z";
    const weekAhead = "2018-01-10T20:00:00.000Z";
    const timestamps = [expected, weekAhead];
    const filters = sensorReadingsState();
    filters.endDate = moment(weekAhead).unix() - 1;
    filters.showPreviousPeriod = true;
    const result = filterSensorReadings(
      createDatedReading(timestamps), filters)("previous");
    expect(result.length).toEqual(1);
    expect(result[0].body.read_at).toEqual(expected);
  });

  it("filters by sensor", () => {
    const expected = 10;
    const sensor = fakeSensor();
    sensor.body.pin = expected;
    const pins = [expected, 11];
    const filters = sensorReadingsState();
    filters.endDate = moment(defaultReadAt).unix() + 1;
    filters.sensor = sensor;
    const result = filterSensorReadings(
      createPinnedReading(pins), filters)("current");
    expect(result.length).toEqual(1);
    expect(result[0].body.pin).toEqual(expected);
  });

  it("filters by location", () => {
    const expected = { x: 10, y: 20, z: 30 };
    const locations = [expected, { x: 0, y: 0, z: 0 }];
    const filters = sensorReadingsState();
    filters.endDate = moment(defaultReadAt).unix() + 1;
    filters.xyzLocation = expected;
    const result = filterSensorReadings(
      createLocatedReading(locations), filters)("current");
    expect(result.length).toEqual(1);
    expect(result[0].body.x).toEqual(expected.x);
    expect(result[0].body.y).toEqual(expected.y);
    expect(result[0].body.z).toEqual(expected.z);
  });

  it("filters by location with deviation", () => {
    const expected = { x: 10, y: 20, z: undefined };
    const locations = [{ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0 }];
    const filters = sensorReadingsState();
    filters.endDate = moment(defaultReadAt).unix() + 1;
    filters.xyzLocation = expected;
    filters.deviation = 100;
    const result = filterSensorReadings(
      createLocatedReading(locations), filters)("current");
    expect(result.length).toEqual(2);
  });
});
