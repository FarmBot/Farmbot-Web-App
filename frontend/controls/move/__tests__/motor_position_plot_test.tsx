import React from "react";
import { render } from "@testing-library/react";
import {
  MotorPositionPlot, MotorPositionHistory, MotorPositionPlotProps,
  updateMotorHistoryArray,
} from "../motor_position_plot";
import { BotPosition } from "../../../devices/interfaces";
import { ValidLocationData } from "../../../util/location";
import { bot } from "../../../__test_support__/fake_state/bot";

const fakePosition = (): BotPosition => ({ x: 0, y: 0, z: 0 });
const fakeLocationData = (): ValidLocationData => ({
  position: fakePosition(),
  scaled_encoders: fakePosition(),
  raw_encoders: fakePosition(),
  load: fakePosition(),
  axis_states: { x: "idle", y: "cruise", z: "idle" },
});

describe("<MotorPositionPlot />", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest as any).setSystemTime?.(1020000);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const fakeProps = (): MotorPositionPlotProps => ({
    locationData: fakeLocationData(),
  });

  it("renders", () => {
    const { container } = render(<MotorPositionPlot {...fakeProps()} />);
    ["x", "y", "z", "position", "seconds ago", "120", "100"].map(string =>
      expect(container.textContent?.toLowerCase()).toContain(string));
  });

  it("renders motor position", () => {
    const location1 = fakeLocationData();
    const location2 = fakeLocationData();
    location2.position.x = 100;
    sessionStorage.setItem(MotorPositionHistory.array, JSON.stringify([
      { timestamp: 1000000, locationData: location1 },
      { timestamp: 1010000, locationData: location2 },
    ]));
    const { container } = render(<MotorPositionPlot {...fakeProps()} />);
    expect(container.innerHTML).toContain("M 120,-12.5 L 120,-12.5 L 110,0");
    expect(container.innerHTML).toContain("M 120,0 L 120,0 L 110,0");
  });

  it("shares the encoder scale with the axis labels and skips missing samples",
    () => {
      const start = fakeLocationData();
      const middle = fakeLocationData();
      const end = fakeLocationData();
      start.position.y = 100;
      middle.position.y = undefined;
      middle.scaled_encoders.y = 350;
      end.position.y = 200;
      end.scaled_encoders.y = 250;
      sessionStorage.setItem(MotorPositionHistory.array, JSON.stringify([
        { timestamp: 1000000, locationData: start },
        { timestamp: 1001000, locationData: middle },
        { timestamp: 1002000, locationData: end },
      ]));
      const { container } = render(
        <MotorPositionPlot {...fakeProps()} encoders={true} />);
      const labels = container.querySelector("#y_axis_labels");
      expect(labels).toHaveTextContent("400");
      const traces = container.querySelectorAll("#plot_lines #y-axis path");
      expect(traces[0]).toHaveAttribute("d",
        "M 120,-12.5 L 120,-12.5 L 118,-6.25 ");
      expect(traces[1]).toHaveAttribute("d",
        "M 120,-15.625 L 120,-15.625 L 119,-21.875 L 118,0 ");
    });

  it("renders motor load", () => {
    const location1 = fakeLocationData();
    const location2 = fakeLocationData();
    location2.load.x = 100;
    location2.axis_states.x = "cruise";
    location1.load.x = 50;
    location1.axis_states.x = "idle";
    sessionStorage.setItem(MotorPositionHistory.array, JSON.stringify([
      { timestamp: 1000000, locationData: location1 },
      { timestamp: 1010000, locationData: location2 },
    ]));
    const p = fakeProps();
    p.load = true;
    p.firmwareSettings = bot.hardware.mcu_params;
    p.firmwareSettings.encoder_missed_steps_max_x = 100;
    p.firmwareSettings.encoder_missed_steps_max_y = 100;
    p.firmwareSettings.encoder_missed_steps_max_z = 100;
    const { container } = render(<MotorPositionPlot {...p} />);
    expect(container.innerHTML).toContain("M 120,-25 L 120,-50 L 110,0");
    expect(container.innerHTML).toContain("M 120,0 L 120,0 L 110,0");
    expect(container.innerHTML).toContain("line x1=\"0\" y1=\"-50\" x2=\"120\"");
  });

  it("handles undefined data", () => {
    const location1 = fakeLocationData();
    const location2 = fakeLocationData();
    location2.position.x = undefined;
    sessionStorage.setItem(MotorPositionHistory.array, JSON.stringify([
      { timestamp: 1000000, locationData: location1 },
      { timestamp: 1010000, locationData: location2 },
    ]));
    const { container } = render(<MotorPositionPlot {...fakeProps()} />);
    expect(container.innerHTML).not.toContain("M 120,-12.5 L 120,-12.5 L 110,0");
    expect(container.innerHTML).toContain("M 120,0 L 120,0 L 110,0");
  });
});

describe("updateMotorHistoryArray()", () => {
  beforeEach(() => {
    sessionStorage.clear();
    jest.useFakeTimers();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (jest as any).setSystemTime?.(1020000);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("initializes array", () => {
    expect(sessionStorage.getItem(MotorPositionHistory.array)).toBeFalsy();
    const locationData = fakeLocationData();
    const result = updateMotorHistoryArray(locationData);
    const expected = [{ timestamp: 1020000, locationData }];
    expect(result).toEqual(expected);
    expect(JSON.parse("" + sessionStorage.getItem(MotorPositionHistory.array)))
      .toEqual(expected);
  });

  it("doesn't add duplicate data to array", () => {
    const locationData = fakeLocationData();
    updateMotorHistoryArray(locationData);
    const result = updateMotorHistoryArray(locationData);
    expect(result.length).toEqual(1);
  });
});
