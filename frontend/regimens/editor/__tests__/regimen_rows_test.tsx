import React from "react";
import { render, fireEvent } from "@testing-library/react";
import { RegimenRows } from "../regimen_rows";
import { RegimenRowsProps } from "../interfaces";
import { fakeRegimen } from "../../../__test_support__/fake_state/resources";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import * as crud from "../../../api/crud";
import { VariableDeclaration } from "farmbot";

const testVariable: VariableDeclaration = {
  kind: "variable_declaration",
  args: {
    label: "variable", data_value: {
      kind: "coordinate", args: { x: 1, y: 2, z: 3 }
    }
  }
};

let overwriteSpy: jest.SpyInstance;

beforeEach(() => {
  overwriteSpy = jest.spyOn(crud, "overwrite").mockImplementation(jest.fn());
});

afterEach(() => {
  overwriteSpy.mockRestore();
});

describe("<RegimenRows />", () => {
  const fakeProps = (): RegimenRowsProps => {
    const regimen = fakeRegimen();
    return {
      regimen: fakeRegimen(),
      calendar: [{
        day: "1",
        items: [{
          sequenceName: "Item 0",
          color: "red",
          hhmm: "10:00",
          sortKey: 0,
          day: 1,
          dispatch: jest.fn(),
          regimen: regimen,
          item: {
            sequence_id: 0, time_offset: 1000
          },
          variables: [undefined],
        }]
      }],
      dispatch: jest.fn(),
      resources: buildResourceIndex([]).index,
    };
  };

  it("renders", () => {
    const { container } = render(<RegimenRows {...fakeProps()} />);
    ["Day", "Item 0", "10:00"].map(string =>
      expect(container.textContent).toContain(string));
  });

  it("sizes each day for its own events", () => {
    const p = fakeProps();
    const { items } = p.calendar[0];
    items[0].variables = [];
    p.calendar.push({ day: "2", items: [...items, ...items] });
    const { container } = render(<RegimenRows {...p} />);
    const days = container.querySelectorAll<HTMLElement>(".regimen-day");
    expect(Array.from(days, day => day.style.getPropertyValue("--events")))
      .toEqual(["1", "2"]);
  });

  it("removes regimen item", () => {
    const keptItem = { sequence_id: 1, time_offset: 1000 };
    const p = fakeProps();
    p.calendar[0].items[0].regimen.body.regimen_items =
      [p.calendar[0].items[0].item, keptItem];
    const { container } = render(<RegimenRows {...p} />);
    fireEvent.click(container.querySelector(".fa-trash.regimen-control") as Element);
    expect(overwriteSpy).toHaveBeenCalledWith(expect.any(Object),
      expect.objectContaining({ regimen_items: [keptItem] }));
  });

  it("shows location variable label: coordinate", () => {
    const p = fakeProps();
    p.calendar[0].items[0].regimen.body.body = [testVariable];
    p.calendar[0].items[0].variables = [testVariable.args.label];
    const { container } = render(<RegimenRows {...p} />);
    expect((container.querySelector(".regimen-event-variable") as Element).textContent)
      .toEqual("variable - Coordinate (1, 2, 3)");
  });

  it("doesn't show location variable label", () => {
    const p = fakeProps();
    p.calendar[0].items[0].regimen.body.body = [];
    p.calendar[0].items[0].variables = ["variable"];
    const { container } = render(<RegimenRows {...p} />);
    expect(container.querySelectorAll(".regimen-event-variable").length).toEqual(0);
  });
});
