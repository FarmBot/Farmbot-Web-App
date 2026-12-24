import React from "react";
import moment from "moment";
import { render, fireEvent } from "@testing-library/react";
import {
  TimePeriodSelection, getEndDate, DateDisplay,
} from "../time_period_selection";
import { fakeSensorReading } from "../../../__test_support__/fake_state/resources";
import { TimePeriodSelectionProps, DateDisplayProps } from "../interfaces";
import { fakeTimeSettings } from "../../../__test_support__/fake_time_settings";
import * as ui from "../../../ui";
import { FBSelectProps } from "../../../ui/new_fb_select";
import { BIProps } from "../../../ui/blurable_input";

let fbSelectSpy: jest.SpyInstance;
let blurableInputSpy: jest.SpyInstance;

beforeEach(() => {
  fbSelectSpy = jest.spyOn(ui, "FBSelect")
    .mockImplementation(((props: FBSelectProps) =>
      <button className="fb-select-mock"
        onClick={() => props.onChange({ label: "", value: 100 })}>
        {props.selectedItem?.label}
      </button>) as never);
  blurableInputSpy = jest.spyOn(ui, "BlurableInput")
    .mockImplementation(((props: BIProps) =>
      <input className="blurable-input-mock"
        defaultValue={String(props.value)}
        onBlur={e => props.onCommit(e)}
        onChange={() => { }} />) as never);
});

afterEach(() => {
  fbSelectSpy.mockRestore();
  blurableInputSpy.mockRestore();
});

describe("<TimePeriodSelection />", () => {
  function fakeProps(): TimePeriodSelectionProps {
    return {
      timePeriod: 3600 * 24,
      endDate: 1515715140,
      showPreviousPeriod: false,
      setEndDate: jest.fn(),
      setPeriod: jest.fn(),
      togglePrevious: jest.fn(),
    };
  }

  it("renders", () => {
    const { container } = render(<TimePeriodSelection {...fakeProps()} />);
    const txt = container.textContent?.toLowerCase() || "";
    ["time period", "day", "period end date", "show previous"]
      .map(string => expect(txt).toContain(string));
  });

  it("changes time period", () => {
    const p = fakeProps();
    const { container } = render(<TimePeriodSelection {...p} />);
    fireEvent.click(container.querySelector(".fb-select-mock") as Element);
    expect(p.setPeriod).toHaveBeenCalledWith(100);
  });

  it("changes end date", () => {
    const p = fakeProps();
    const { container } = render(<TimePeriodSelection {...p} />);
    const input = container.querySelector(".blurable-input-mock") as Element;
    fireEvent.change(input, { target: { value: "2002-01-10" } });
    fireEvent.blur(input);
    expect(p.setEndDate).toHaveBeenCalledWith(expect.any(Number));
  });

  it("sets the end date to the current day when the clock is clicked", () => {
    const p = fakeProps();
    const { container } = render(<TimePeriodSelection {...p} />);
    const now = moment("2025-08-12T14:00:00");
    const clock = jest.spyOn(Date, "now").mockReturnValue(now.valueOf());
    try {
      fireEvent.click(container.querySelector("i") as Element);
      expect(p.setEndDate).toHaveBeenCalledWith(now.startOf("day").unix());
    } finally {
      clock.mockRestore();
    }
  });
});

describe("getEndDate()", () => {
  it("returns the start of the latest reading's day", () => {
    const latest = fakeSensorReading();
    latest.body.read_at = "2020-01-20T12:00:00Z";
    expect(getEndDate([fakeSensorReading(), latest])).toEqual(
      moment(latest.body.read_at).startOf("day").unix());
  });

  it("returns current date", () => {
    expect(getEndDate([])).toEqual(moment().startOf("day").unix());
  });
});

describe("<DateDisplay />", () => {
  function fakeProps(): DateDisplayProps {
    return {
      timePeriod: 3600 * 24 * 7,
      endDate: 1515715140,
      showPreviousPeriod: true,
      timeSettings: fakeTimeSettings(),
    };
  }

  it("renders", () => {
    const { container } = render(<DateDisplay {...fakeProps()} />);
    const txt = container.textContent?.toLowerCase() || "";
    ["date", "january 4–january 11 (december 28–january 4)"]
      .map(string => expect(txt).toContain(string));
  });
});
