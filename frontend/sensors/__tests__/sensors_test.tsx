import React from "react";
import { render } from "@testing-library/react";
import {
  RawDesignerSensors as DesignerSensors,
  DesignerSensorsProps,
  mapStateToProps,
} from "../sensors";
import { fakeTimeSettings } from "../../__test_support__/fake_time_settings";
import { bot } from "../../__test_support__/fake_state/bot";
import { fakeState } from "../../__test_support__/fake_state";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import {
  fakeSensor, fakeSensorReading,
} from "../../__test_support__/fake_state/resources";
import { selectAllPeripherals } from "../../resources/selectors";

describe("<DesignerSensors />", () => {
  const fakeProps = (): DesignerSensorsProps => ({
    dispatch: jest.fn(),
    timeSettings: fakeTimeSettings(),
    sensors: [],
    peripherals: [],
    bot: bot,
    firmwareHardware: undefined,
    sensorReadings: [],
  });

  it("renders sensors panel", () => {
    const { container } = render(<DesignerSensors {...fakeProps()} />);
    ["sensors", "history"].map(string =>
      expect(container.textContent?.toLowerCase()).toContain(string));
  });
});

describe("mapStateToProps()", () => {
  it("shares history across bot updates and picks up new readings", () => {
    const state = fakeState();
    const sensor = fakeSensor();
    const reading = fakeSensorReading();
    state.resources = buildResourceIndex([sensor, reading]);
    const first = mapStateToProps(state);
    const nextBot = { ...state.bot, demoQueueLength: 4 };
    const next = mapStateToProps({ ...state, bot: nextBot });
    expect(next.bot).toBe(nextBot);
    expect(next.sensors).toBe(first.sensors);
    expect(next.sensorReadings).toBe(first.sensorReadings);
    expect(next.timeSettings).toBe(first.timeSettings);
    state.resources = buildResourceIndex([sensor, reading, fakeSensorReading()]);
    expect(mapStateToProps(state).sensorReadings).toHaveLength(2);
  });

  it("returns props", () => {
    const state = fakeState();
    const props = mapStateToProps(state);
    expect(props.firmwareHardware).toEqual(undefined);
    expect(props.peripherals)
      .toEqual(selectAllPeripherals(state.resources.index));
  });
});
