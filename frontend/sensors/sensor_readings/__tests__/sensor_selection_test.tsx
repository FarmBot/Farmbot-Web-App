import React from "react";
import { last } from "lodash";
import { render, fireEvent } from "@testing-library/react";
import { SensorSelection } from "../sensor_selection";
import { fakeSensor } from "../../../__test_support__/fake_state/resources";
import { SensorSelectionProps } from "../interfaces";
import * as translations from "../../../i18next_wrapper";
import * as ui from "../../../ui";
import { FBSelectProps } from "../../../ui/new_fb_select";

let fbSelectSpy: jest.SpyInstance;

beforeEach(() => {
  fbSelectSpy = jest.spyOn(ui, "FBSelect")
    .mockImplementation(((props: FBSelectProps) =>
      <button className="fb-select-mock"
        onClick={() =>
          props.onChange({ label: "", value: props.list?.[0]?.value ?? "" })}>
        {props.selectedItem?.label}
      </button>) as never);
});

afterEach(() => {
  fbSelectSpy.mockRestore();
});

describe("<SensorSelection />", () => {
  const fakeProps = (): SensorSelectionProps => ({
    selectedSensor: undefined,
    sensors: [],
    setSensor: jest.fn(),
    allOption: true,
  });

  it("labels the unfiltered choice when allowed", () => {
    const p = fakeProps();
    const translate = jest.spyOn(translations, "t").mockImplementation(
      key => key == "All" ? "Todos" : key);
    try {
      const { getByRole, rerender } = render(<SensorSelection {...p} />);
      expect(getByRole("button")).toHaveTextContent("Todos");
      rerender(<SensorSelection {...p} allOption={false} />);
      expect(last(fbSelectSpy.mock.calls)?.[0]).toMatchObject({
        selectedItem: undefined, allowEmpty: false,
      });
    } finally {
      translate.mockRestore();
    }
  });

  it("renders", () => {
    const { container } = render(<SensorSelection {...fakeProps()} />);
    const txt = container.textContent?.toLowerCase() || "";
    ["sensor", "all"]
      .map(string => expect(txt).toContain(string));
  });

  it("renders selected sensor", () => {
    const s = fakeSensor();
    const p = fakeProps();
    p.selectedSensor = s;
    p.sensors = [s];
    const { container } = render(<SensorSelection {...p} />);
    expect(container.textContent).toContain(s.body.label);
  });

  it("selects sensor", () => {
    const s = fakeSensor();
    const p = fakeProps();
    p.sensors = [s];
    const { container } = render(<SensorSelection {...p} />);
    fireEvent.click(container.querySelector(".fb-select-mock") as Element);
    expect(p.setSensor).toHaveBeenCalledWith(s);
  });
});
