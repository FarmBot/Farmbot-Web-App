import React from "react";
import { fireEvent, render } from "@testing-library/react";
import {
  StepIconGroup, StepIconBarProps, StepUpDownButtonPopover,
} from "../step_icon_group";
import { fakeSequence } from "../../../__test_support__/fake_state/resources";
import { fakeDevice } from "../../../__test_support__/resource_index_builder";
import { Actions } from "../../../constants";
import * as selectors from "../../../resources/selectors";
import { error } from "../../../toast/toast";
import * as stepTiles from "../../step_tiles";
import { Path } from "../../../internal_urls";
import { emptyState } from "../../../resources/reducer";
import { StateToggleKey } from "../step_wrapper";

let removeSpy: jest.SpyInstance;
let moveSpy: jest.SpyInstance;

beforeEach(() => {
  removeSpy = jest.spyOn(stepTiles, "remove").mockImplementation(jest.fn());
  moveSpy = jest.spyOn(stepTiles, "move").mockImplementation(jest.fn());
});

afterEach(() => {
  removeSpy.mockRestore();
  moveSpy.mockRestore();
});

describe("<StepIconGroup />", () => {
  const fakeProps = (): StepIconBarProps => ({
    index: 0,
    dispatch: jest.fn(),
    readOnly: false,
    step: { kind: "wait", args: { milliseconds: 100 } },
    sequence: fakeSequence(),
    executeSequenceName: undefined,
    viewRaw: undefined,
    toggleViewRaw: undefined,
    links: undefined,
    helpText: "helpful text",
    confirmStepDeletion: false,
    isProcessing: false,
    togglePrompt: jest.fn(),
    sequencesState: emptyState().consumers.sequences,
  });

  const getMovePopover = (props: StepIconBarProps) => {
    const wrapper =
      StepIconGroup(props) as React.ReactElement<{ children?: React.ReactNode }>;
    const children = React.Children.toArray(wrapper.props.children) as
      React.ReactElement<{ onMove: (delta: number) => () => void }>[];
    return children.find(child =>
      child.type === StepUpDownButtonPopover) as
      React.ReactElement<{ onMove: (delta: number) => () => void }>;
  };

  it("renders", () => {
    const { container } = render(<StepIconGroup {...fakeProps()} />);
    expect(container.querySelectorAll(".step-control-icons").length).toEqual(1);
    expect(container.querySelectorAll(".fa-trash").length).toEqual(1);
    expect(container.querySelectorAll(".fa-clone").length).toEqual(1);
    expect(container.querySelectorAll(".fa-arrows-v").length).toEqual(1);
  });

  it("renders monaco editor enabled", () => {
    const p = fakeProps();
    p.stateToggles = {
      [StateToggleKey.monacoEditor]: { enabled: true, toggle: () => false }
    };
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelector(".fa-font")?.classList.contains("active"))
      .toEqual(false);
  });

  it("renders monaco editor disabled", () => {
    const p = fakeProps();
    p.stateToggles = {
      [StateToggleKey.monacoEditor]: { enabled: false, toggle: () => true }
    };
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelector(".fa-font")?.classList.contains("active"))
      .toEqual(true);
  });

  it("renders expanded editor enabled", () => {
    const p = fakeProps();
    p.stateToggles = {
      [StateToggleKey.luaExpanded]: { enabled: true, toggle: () => false }
    };
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelectorAll(".fa-expand").length).toEqual(0);
    expect(container.querySelectorAll(".fa-compress").length).toEqual(1);
  });

  it("renders expanded editor disabled", () => {
    const p = fakeProps();
    p.stateToggles = {
      [StateToggleKey.luaExpanded]: { enabled: false, toggle: () => true }
    };
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelectorAll(".fa-expand").length).toEqual(1);
    expect(container.querySelectorAll(".fa-compress").length).toEqual(0);
  });

  it("renders celery script view enabled", () => {
    const p = fakeProps();
    p.viewRaw = true;
    p.toggleViewRaw = () => false;
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelector(".fa-code")?.classList.contains("active"))
      .toEqual(true);
  });

  it("renders prompt", () => {
    const p = fakeProps();
    p.step.kind = "lua";
    p.readOnly = false;
    p.isProcessing = false;
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelectorAll(".fa-magic").length).toEqual(1);
  });

  it("renders celery script view disabled", () => {
    const p = fakeProps();
    p.viewRaw = false;
    p.toggleViewRaw = () => true;
    const { container } = render(<StepIconGroup {...p} />);
    expect(container.querySelector(".fa-code")?.classList.contains("active"))
      .toEqual(false);
  });

  it("deletes step", () => {
    const { container } = render(<StepIconGroup {...fakeProps()} />);
    const icon = container.querySelector(".fa-trash");
    if (!icon) { throw new Error("Expected trash icon"); }
    fireEvent.click(icon);
    expect(stepTiles.remove)
      .toHaveBeenCalledWith(expect.objectContaining({ index: 0 }));
  });

  const duplicateWait = (limit: number) => {
    jest.spyOn(selectors, "getDeviceAccountSettings")
      .mockReturnValue(fakeDevice({ max_sequence_length: limit }));
    const p = fakeProps();
    p.sequence.body.body = [p.step];
    const dispatch = jest.fn();
    const { getByTitle } = render(<StepIconGroup {...p} dispatch={dispatch} />);
    fireEvent.click(getByTitle("duplicate step"));
    return { dispatch, sequence: p.sequence, step: p.step };
  };

  it("duplicates a step up to the sequence limit", () => {
    const { dispatch, sequence, step } = duplicateWait(2);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0]).toMatchObject({
      type: Actions.OVERWRITE_RESOURCE,
      payload: { uuid: sequence.uuid, update: { body: [step, step] } },
    });
    expect(sequence.body.body).toEqual([step]);
  });

  it("warns without editing when duplicating at the sequence limit", () => {
    const { dispatch } = duplicateWait(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining(
      "The maximum number of steps allowed in one sequence is 1."));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("moves step", () => {
    getMovePopover(fakeProps()).props.onMove(-1)();
    expect(stepTiles.move).toHaveBeenCalledWith(expect.objectContaining({
      from: 0,
      to: 0,
      step: fakeProps().step
    }));
  });

  it("navigates to sequence", () => {
    const p = fakeProps();
    p.executeSequenceName = "My Sequence";
    const { container } = render(<StepIconGroup {...p} />);
    const icon = container.querySelector(".fa-external-link");
    if (!icon) { throw new Error("Expected sequence-link icon"); }
    fireEvent.click(icon);
    expect(mockNavigate).toHaveBeenCalledWith(Path.sequences("My_Sequence"));
  });
});
