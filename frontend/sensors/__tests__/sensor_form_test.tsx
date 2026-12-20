import React from "react";
import { fireEvent, render } from "@testing-library/react";
import {
  SensorForm, SensorTypeDropdown,
} from "../sensor_form";
import { SensorFormProps } from "../interfaces";
import { fakeSensor } from "../../__test_support__/fake_state/resources";
import { Actions } from "../../constants";

describe("<SensorForm/>", function () {
  const fakeProps = (): SensorFormProps => {
    const fakeSensor1 = fakeSensor();
    const fakeSensor2 = fakeSensor();
    fakeSensor1.body.id = 1;
    fakeSensor1.body.pin = 51;
    fakeSensor1.body.type = "current";
    fakeSensor1.body.label = "GPIO 51";
    fakeSensor2.body.id = 2;
    fakeSensor2.body.pin = 50;
    fakeSensor2.body.label = "GPIO 50 - Moisture";
    return {
      dispatch: jest.fn(),
      sensors: [fakeSensor2, fakeSensor1]
    };
  };

  it("renders a list of editable sensors, in sorted order", () => {
    const p = fakeProps();
    const { container, rerender } = render(<SensorForm {...p} />);
    const [first, second] = container.querySelectorAll(".sensor-form-grid");
    const name = first.querySelector("input")!;
    expect(name.value).toEqual("GPIO 51");
    expect(second.querySelector("input")?.value).toEqual("GPIO 50 - Moisture");
    expect(first.textContent).toContain("Pin 51");
    expect(second.textContent).toContain("Pin 50");
    expect(first.textContent).toContain("Digital");
    expect(second.textContent).toContain("Digital");

    const [other, sensor] = p.sensors;
    fireEvent.change(name, { target: { value: "Probe" } });
    expect(p.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.EDIT_RESOURCE,
      payload: expect.objectContaining({
        uuid: sensor.uuid, update: { label: "Probe" },
      }),
    }));
    const body = { ...sensor.body, label: "Probe" };
    rerender(<SensorForm {...p} sensors={[other, { ...sensor, body }]} />);
    expect(name.value).toEqual("Probe");
    expect(first.textContent).toContain("Current");
    expect(second.textContent).toContain("None");
  });

  it("updates the sensor type", () => {
    const sensor = fakeSensor();
    sensor.body.type = "current";
    const dispatch = jest.fn();
    const dropdown = SensorTypeDropdown({ dispatch, sensor });
    expect(dropdown.props.list.map((item: { value: string }) => item.value))
      .toEqual([
        "soil_moisture", "tool_verification", "current", "none",
      ]);
    expect(dropdown.props.selectedItem)
      .toEqual({ label: "Current", value: "current" });
    dropdown.props.onChange({ label: "Soil Moisture", value: "soil_moisture" });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.EDIT_RESOURCE,
      payload: expect.objectContaining({
        uuid: sensor.uuid,
        update: { type: "soil_moisture" },
      }),
    }));
  });
});
