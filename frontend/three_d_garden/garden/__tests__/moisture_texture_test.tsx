import React from "react";
import { ANALOG } from "farmbot";
import { render } from "@testing-library/react";
import {
  buildMoistureInstanceBuffers, getMoistureOpacity, moistureReadingsPropsEqual,
  moistureSurfacePropsEqual, MoistureSurface, MoistureSurfaceProps,
} from "../moisture_texture";
import { clone } from "lodash";
import { INITIAL } from "../../config";
import {
  fakeSensor, fakeSensorReading,
} from "../../../__test_support__/fake_state/resources";
import * as interpolationMap from
  "../../../farm_designer/map/layers/points/interpolation_data";
import { getMoistureColor } from
  "../../../farm_designer/map/layers/sensor_readings/sensor_readings_layer";

describe("<MoistureSurface />", () => {
  const fakeProps = (): MoistureSurfaceProps => ({
    config: clone(INITIAL),
    sensors: [],
    sensorReadings: [],
    showMoistureReadings: true,
    showMoistureMap: true,
    position: [0, 0, 0],
    color: "black",
    radius: 10,
  });

  it("renders with readings", () => {
    const p = fakeProps();
    p.showMoistureReadings = true;
    const reading = fakeSensorReading();
    reading.body.pin = 1;
    reading.body.mode = 1;
    p.sensorReadings = [reading];
    const sensor = fakeSensor();
    sensor.body.pin = 1;
    sensor.body.label = "arbitrary sensor";
    sensor.body.type = "soil_moisture";
    p.sensors = [sensor];
    const { container } = render(<MoistureSurface {...p} />);
    expect(container).toContainHTML("moisture-layer");
  });

  it("renders without readings", () => {
    const p = fakeProps();
    p.showMoistureReadings = false;
    const { container } = render(<MoistureSurface {...p} />);
    expect(container).toContainHTML("moisture-layer");
  });

  it("renders readings with a native instanced mesh", () => {
    const p = fakeProps();
    p.showMoistureMap = false;
    p.sensorReadings = [fakeSensorReading(), fakeSensorReading()];
    const { container } = render(<MoistureSurface {...p} />);
    const mesh = container.querySelector("instancedmesh");
    expect(mesh).toBeTruthy();
    expect(mesh?.getAttribute("count")).toEqual("2");
  });

  it("renders the moisture map with a native instanced mesh", () => {
    const p = fakeProps();
    p.showMoistureReadings = false;
    p.config.bedLengthOuter = 100;
    p.config.bedWidthOuter = 100;
    p.config.interpolationStepSize = 50;
    const sensor = fakeSensor();
    const reading = fakeSensorReading();
    Object.assign(sensor.body, { pin: 1, type: "soil_moisture" });
    Object.assign(reading.body, { pin: 1, mode: ANALOG, x: 0, y: 0, value: 200 });
    p.sensors = [sensor];
    p.sensorReadings = [reading];
    const { container } = render(<MoistureSurface {...p} />);
    expect(container.querySelector("instancedmesh")?.getAttribute("count"))
      .toEqual("4");
    expect(container.querySelector(".instances")).toBeFalsy();
    expect(container.querySelector(".instance")).toBeFalsy();
  });

  it("builds moisture map instance buffers", () => {
    const buffers = buildMoistureInstanceBuffers([
      { x: 10, y: 20, z: 800 },
      { x: 30, y: 40, z: 950 },
    ]);

    expect(Array.from(buffers.matrices)).toEqual([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      10, 20, 400, 1,
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      30, 40, 475, 1,
    ]);
    expect(Array.from(buffers.colors)).toEqual([0, 0, 1, 0, 0, 0]);
    expect(buffers.opacities[0]).toBeCloseTo(getMoistureOpacity(800));
    expect(buffers.opacities[1]).toBeCloseTo(getMoistureOpacity(950));
  });

  it("skips interpolation when the moisture map is hidden", () => {
    const generateData = jest.spyOn(interpolationMap, "generateData");
    const p = fakeProps();
    p.showMoistureMap = false;
    render(<MoistureSurface {...p} />);
    expect(generateData).not.toHaveBeenCalled();
  });

  it("calculates moisture opacity without parsing color strings", () => {
    [0, 200, 700, 900, 1024].map(value =>
      expect(getMoistureOpacity(value)).toEqual(getMoistureColor(value).a));
  });

  it("compares only moisture reading inputs that affect rendering", () => {
    const readings = [fakeSensorReading()];
    const previous = {
      readings,
      config: clone(INITIAL),
      color: "green",
      radius: 50,
      applyOffset: true,
      readingZOverride: 100,
    };

    expect(moistureReadingsPropsEqual(previous, {
      ...previous,
      config: { ...previous.config, sun: previous.config.sun + 1 },
    })).toBeTruthy();

    expect(moistureReadingsPropsEqual(previous, {
      ...previous,
      readings: [fakeSensorReading()],
    })).toBeFalsy();

    expect(moistureReadingsPropsEqual(previous, {
      ...previous,
      color: "blue",
    })).toBeFalsy();

    expect(moistureReadingsPropsEqual(previous, {
      ...previous,
      radius: 25,
    })).toBeFalsy();

    expect(moistureReadingsPropsEqual(previous, {
      ...previous,
      config: { ...previous.config, bedXOffset: previous.config.bedXOffset + 1 },
    })).toBeFalsy();
  });

  it("compares only moisture surface inputs that affect rendering", () => {
    const previous = fakeProps();

    expect(moistureSurfacePropsEqual(previous, {
      ...previous,
      position: [...previous.position],
      config: { ...previous.config, sun: previous.config.sun + 1 },
    })).toBeTruthy();

    expect(moistureSurfacePropsEqual(previous, {
      ...previous,
      position: [
        previous.position[0] + 1,
        previous.position[1],
        previous.position[2],
      ],
    })).toBeFalsy();

    expect(moistureSurfacePropsEqual(previous, {
      ...previous,
      sensorReadings: [fakeSensorReading()],
    })).toBeFalsy();

    expect(moistureSurfacePropsEqual(previous, {
      ...previous,
      showMoistureMap: false,
    })).toBeFalsy();

    expect(moistureSurfacePropsEqual(previous, {
      ...previous,
      config: {
        ...previous.config,
        interpolationStepSize: previous.config.interpolationStepSize + 1,
      },
    })).toBeFalsy();
  });
});
