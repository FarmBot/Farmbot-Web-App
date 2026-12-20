import React from "react";
import { act, render, fireEvent } from "@testing-library/react";
import { range } from "lodash";
import { SensorReadingsTable } from "../table";
import { SensorReadingsTableProps } from "../interfaces";
import {
  fakeSensorReading, fakeSensor,
} from "../../../__test_support__/fake_state/resources";
import { fakeTimeSettings } from "../../../__test_support__/fake_time_settings";
import { destroy } from "../../../api/crud";
import * as crud from "../../../api/crud";

let destroySpy: jest.SpyInstance;

beforeEach(() => {
  destroySpy = jest.spyOn(crud, "destroy")
    .mockImplementation(jest.fn());
});

afterEach(() => {
  destroySpy.mockRestore();
});

describe("<SensorReadingsTable />", () => {
  const fakeProps = (sr = fakeSensorReading()): SensorReadingsTableProps => ({
    readingsForPeriod: () => [sr],
    sensors: [fakeSensor()],
    timeSettings: fakeTimeSettings(),
    hover: jest.fn(),
    hovered: undefined,
    dispatch: jest.fn(),
  });

  it("renders", () => {
    const { container } = render(<SensorReadingsTable {...fakeProps()} />);
    const txt = container.textContent?.toLowerCase() || "";
    ["sensor", "value", "mode", "(x, y, z)", "time",
      "(pin 1)", "10, 20, 30", "digital"]
      .map(string => expect(txt).toContain(string));
  });

  it("handles missing pin", () => {
    const p = fakeProps();
    p.sensors[0].body.pin = undefined;
    const sr = fakeSensorReading();
    sr.body.pin = 0;
    p.readingsForPeriod = () => [sr];
    const { container } = render(<SensorReadingsTable {...p} />);
    const txt = container.textContent?.toLowerCase() || "";
    ["sensor", "value", "mode", "(x, y, z)", "time",
      "(pin 0)", "10, 20, 30", "digital"]
      .map(string => expect(txt).toContain(string));
  });

  it("renders analog mode", () => {
    const p = fakeProps();
    const sr = fakeSensorReading();
    sr.body.mode = 1;
    p.readingsForPeriod = () => [sr];
    const { container } = render(<SensorReadingsTable {...p} />);
    expect(container.textContent?.toLowerCase()).toContain("analog");
  });

  it("hovers row", () => {
    const sr = fakeSensorReading();
    const p = fakeProps(sr);
    const { container } = render(<SensorReadingsTable {...p} />);
    const rows = container.querySelectorAll("tr");
    const row = rows.item(rows.length - 1);
    fireEvent.mouseEnter(row);
    expect(p.hover).toHaveBeenCalledWith(sr.uuid);
  });

  it("unhovers row", () => {
    const p = fakeProps();
    const { container } = render(<SensorReadingsTable {...p} />);
    const rows = container.querySelectorAll("tr");
    const row = rows.item(rows.length - 1);
    fireEvent.mouseLeave(row);
    expect(p.hover).toHaveBeenCalledWith(undefined);
  });

  it("moves the selection between readings and clears it on leave", () => {
    const a = fakeSensorReading();
    const b = fakeSensorReading();
    const p = fakeProps();
    p.readingsForPeriod = period => period == "current" ? [a, b] : [];
    const { container, rerender } =
      render(<SensorReadingsTable {...p} hovered={a.uuid} />);
    const rows = container.querySelectorAll(".table-row");
    const selected = () => Array.from(rows, row => row.matches(".selected"));
    expect(selected()).toEqual([false, true]);
    rerender(<SensorReadingsTable {...p} hovered={b.uuid} />);
    expect(selected()).toEqual([true, false]);
    rerender(<SensorReadingsTable {...p} />);
    expect(selected()).toEqual([false, false]);
  });

  it("sizes offscreen pages from the first page and loads them on scroll", () => {
    const original = window.IntersectionObserver;
    let reveal: () => void;
    let resize: () => void;
    const disconnect = jest.fn();
    window.IntersectionObserver = jest.fn(callback => {
      reveal = () => callback([{ isIntersecting: true }]);
      return { observe: jest.fn(), disconnect };
    }) as unknown as typeof IntersectionObserver;
    const sizeObserver = jest.spyOn(globalThis, "ResizeObserver")
      .mockImplementation(callback => ({
        observe: () => {
          resize = () => callback([
            { contentRect: { height: 900 } } as ResizeObserverEntry,
          ], {} as ResizeObserver);
        },
        unobserve: jest.fn(),
        disconnect,
      }));
    try {
      const p = fakeProps();
      const current = range(26).map(() => fakeSensorReading());
      p.readingsForPeriod = period =>
        period == "current" ? current : [fakeSensorReading()];
      const { container, unmount } = render(<SensorReadingsTable {...p} />);
      const table = container.querySelector(".sensor-history-table-contents");
      expect(table).toHaveAttribute("aria-rowcount", "27");
      expect(table?.querySelectorAll(".table-row")).toHaveLength(25);
      act(() => resize());
      expect(table?.getAttribute("style")).toContain("--reading-height: 36px");
      act(() => reveal());
      expect(table?.querySelectorAll(".table-row")).toHaveLength(27);
      expect(table?.querySelector(".previous")).toHaveAttribute(
        "aria-rowindex", "27");
      unmount();
      expect(disconnect).toHaveBeenCalledTimes(2);
    } finally {
      window.IntersectionObserver = original;
      sizeObserver.mockRestore();
    }
  });

  it("deletes reading", () => {
    const sr = fakeSensorReading();
    const p = fakeProps(sr);
    p.hovered = sr.uuid;
    const { container } = render(<SensorReadingsTable {...p} />);
    const rows = container.querySelectorAll("tr");
    const row = rows.item(rows.length - 1);
    expect(row.classList.contains("selected")).toEqual(true);
    fireEvent.click(container.querySelector(".fa-trash") as Element);
    expect(destroy).toHaveBeenCalledWith(sr.uuid);
  });
});
