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
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import {
  fakeSensor, fakeSensorReading, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { edit } from "../../api/crud";
import { resourceReducer } from "../../resources/reducer";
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

  it("shares history during edits and follows time preferences", () => {
    const state = fakeState();
    const sensor = fakeSensor();
    const config = fakeWebAppConfig();
    config.body.time_format_seconds = false;
    const device = fakeDevice();
    const reading = fakeSensorReading();
    state.resources = buildResourceIndex([sensor, config, device, reading]);
    const first = mapStateToProps(state);
    state.resources = resourceReducer(state.resources, edit(sensor, { pin: 8 }));
    const edited = mapStateToProps(state);
    expect(edited.sensors[0].body.pin).toEqual(8);
    expect(edited.sensorReadings).toBe(first.sensorReadings);
    expect(edited.timeSettings).toBe(first.timeSettings);
    state.resources = resourceReducer(state.resources, edit(config, {
      time_format_seconds: true,
    }));
    expect(mapStateToProps(state).timeSettings.seconds).toBeTruthy();
    state.resources = resourceReducer(state.resources, edit(device, {
      tz_offset_hrs: 3,
    }));
    expect(mapStateToProps(state).timeSettings.utcOffset).toEqual(3);
    state.resources = resourceReducer(state.resources, edit(reading, {
      value: 310,
    }));
    expect(mapStateToProps(state).sensorReadings[0].body.value).toEqual(310);
  });

  it("returns props", () => {
    const state = fakeState();
    const props = mapStateToProps(state);
    expect(props.firmwareHardware).toEqual(undefined);
    expect(props.peripherals)
      .toEqual(selectAllPeripherals(state.resources.index));
  });
});
