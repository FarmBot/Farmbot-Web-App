import React from "react";
import { fireEvent, render } from "@testing-library/react";
import {
  RawDesignerRegimenEditor as DesignerRegimenEditor,
} from "../../editor/editor";
import { RegimenEditorProps } from "../interfaces";
import { fakeRegimen } from "../../../__test_support__/fake_state/resources";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import * as activeRegimen from "../../set_active_regimen_by_name";
import { Color } from "farmbot";
import * as crud from "../../../api/crud";
import { NavigationContext } from "../../../routes_helpers";
import { Path } from "../../../internal_urls";
import * as popover from "../../../ui/popover";

let setActiveRegimenByNameSpy: jest.SpyInstance;
let editSpy: jest.SpyInstance;
let popoverSpy: jest.SpyInstance;

beforeEach(() => {
  popoverSpy = jest.spyOn(popover, "Popover")
    .mockImplementation(({ target, content }: popover.PopoverProps) =>
      <div>{target}{content}</div>);
  setActiveRegimenByNameSpy = jest.spyOn(activeRegimen, "setActiveRegimenByName")
    .mockImplementation(jest.fn());
  editSpy = jest.spyOn(crud, "edit").mockImplementation(jest.fn());
});

afterEach(() => {
  popoverSpy.mockRestore();
  setActiveRegimenByNameSpy.mockRestore();
  editSpy.mockRestore();
});

describe("<DesignerRegimenEditor />", () => {
  const fakeProps = (): RegimenEditorProps => ({
    dispatch: jest.fn(),
    resources: buildResourceIndex([]).index,
    current: fakeRegimen(),
    calendar: [],
    variableData: {},
  });

  it("renders", () => {
    const { container } = render(<DesignerRegimenEditor {...fakeProps()} />);
    expect(container.textContent?.toLowerCase()).toContain("save");
  });

  it("handles missing regimen", () => {
    const p = fakeProps();
    p.current = undefined;
    const navigate = jest.fn();
    const dispatch = jest.fn();
    const { container, getByTitle } = render(
      <NavigationContext.Provider value={navigate}>
        <DesignerRegimenEditor {...p} dispatch={dispatch} />
      </NavigationContext.Provider>);
    expect(activeRegimen.setActiveRegimenByName).toHaveBeenCalled();
    expect(container.textContent?.toLowerCase()).toContain("no regimen selected");
    expect(container.innerHTML).not.toContain("select color");
    fireEvent.click(getByTitle("add new regimen"));
    dispatch.mock.calls[0][0](jest.fn());
    expect(navigate).toHaveBeenCalledWith(Path.regimens("New_Regimen_0"));
  });

  it("changes color", () => {
    const p = fakeProps();
    const regimen = fakeRegimen();
    regimen.body.color = "" as Color;
    p.current = regimen;
    render(<DesignerRegimenEditor {...p} />);
    const colorPickerPopover = popoverSpy.mock.calls.find(
      ([popoverProps]) =>
        !!(popoverProps.content as React.ReactElement<{
          onChange?: (color: Color) => void;
        }>)?.props?.onChange);
    const colorPickerCluster = colorPickerPopover?.[0]
      .content as React.ReactElement<{ onChange: (color: Color) => void }>;
    expect(colorPickerCluster).toBeTruthy();
    colorPickerCluster.props.onChange("blue");
    expect(crud.edit).toHaveBeenCalledWith(p.current, { color: "blue" });
  });

  it("active editor", () => {
    const { container } = render(<DesignerRegimenEditor {...fakeProps()} />);
    ["Foo", "Saved", "Schedule item"].map(string =>
      expect(container.textContent).toContain(string));
  });

  it("empty editor", () => {
    const props = fakeProps();
    props.current = undefined;
    const { container } = render(<DesignerRegimenEditor {...props} />);
    ["No Regimen selected."].map(string =>
      expect(container.textContent).toContain(string));
  });
});
