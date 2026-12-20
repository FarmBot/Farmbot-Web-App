import React from "react";
import { mockDispatch } from "../../__test_support__/fake_dispatch";
import { Actions } from "../../constants";
import { Path } from "../../internal_urls";
import { AllSteps, AllStepsProps } from "../all_steps";
import { createEvent, render, fireEvent } from "@testing-library/react";
import {
  fakeSequence, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { maybeTagStep, getStepTag } from "../../resources/sequence_tagging";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import { emptyState } from "../../resources/reducer";
import * as sequenceEditorMiddleActive from "../sequence_editor_middle_active";
import * as stepTiles from "../step_tiles/index";

let addCommandButtonSpy: jest.SpyInstance;
let renderCeleryNodeSpy: jest.SpyInstance;

describe("<AllSteps />", () => {
  beforeEach(() => {
    addCommandButtonSpy = jest.spyOn(sequenceEditorMiddleActive, "AddCommandButton")
      .mockImplementation(() => <div className="add-command-button-mock" />);
    renderCeleryNodeSpy = jest.spyOn(stepTiles, "renderCeleryNode")
      .mockImplementation((props: { currentStep: { kind: string } }) =>
        <div className={`${props.currentStep.kind.replace(/_/g, "-")}-step`} />);
  });

  afterEach(() => {
    addCommandButtonSpy.mockRestore();
    renderCeleryNodeSpy.mockRestore();
  });

  const fakeProps = (): AllStepsProps => ({
    sequence: fakeSequence(),
    sequences: [],
    onDrop: jest.fn(),
    dispatch: jest.fn(),
    readOnly: false,
    resources: buildResourceIndex([]).index,
    sequencesState: emptyState().consumers.sequences,
  });

  it("renders empty sequence", () => {
    const p = fakeProps();
    p.sequence.body.body = undefined;
    const { container } = render(<AllSteps {...p} />);
    expect(container.querySelector(".grid")?.innerHTML).toEqual("");
  });

  it("renders steps", () => {
    const p = fakeProps();
    p.sequence.body.body = [
      { kind: "move_relative", args: { x: 0, y: 0, z: 0, speed: 100 } },
      { kind: "read_pin", args: { pin_number: 0, pin_mode: 0, label: "---" } },
      { kind: "write_pin", args: { pin_number: 0, pin_value: 0, pin_mode: 0 } },
    ];
    p.sequence.body.body.map(step => maybeTagStep(step));
    const { container } = render(<AllSteps {...p} />);
    const html = container.innerHTML;
    ["move-relative-step", "read-pin-step", "write-pin-step"]
      .map(stepClass => expect(html).toContain(stepClass));
  });

  it("renders read-only steps", () => {
    const p = fakeProps();
    p.readOnly = true;
    p.sequence.body.body = [
      { kind: "move_relative", args: { x: 0, y: 0, z: 0, speed: 100 } },
      { kind: "read_pin", args: { pin_number: 0, pin_mode: 0, label: "---" } },
      { kind: "write_pin", args: { pin_number: 0, pin_value: 0, pin_mode: 0 } },
    ];
    p.sequence.body.body.map(step => maybeTagStep(step));
    const { container } = render(<AllSteps {...p} />);
    expect(container.querySelectorAll(".read-only").length).toEqual(3);
  });

  it("calls onDrop", () => {
    const p = fakeProps();
    p.sequence.body.body = [{ kind: "wait", args: { milliseconds: 0 } }];
    p.sequence.body.body.map(step => maybeTagStep(step));
    const { container } = render(<AllSteps {...p} />);
    const dropArea = container.querySelector(".drag-drop-area") as Element;
    const event = createEvent.drop(dropArea);
    Object.defineProperty(event, "dataTransfer", {
      value: { getData: () => "fake key" },
    });
    fireEvent(dropArea, event);
    expect(p.onDrop).toHaveBeenCalledWith(0, "fake key");
  });

  it("highlights visualized steps locally in the 3D editor", () => {
    const p = fakeProps();
    const config = fakeWebAppConfig();
    config.body.three_d_garden = true;
    p.resources = buildResourceIndex([config]).index;
    p.sequence.body.body = [{ kind: "wait", args: { milliseconds: 1000 } }];
    p.sequence.body.body.map(step => maybeTagStep(step));
    const { container, rerender } = render(<AllSteps {...p} />);
    const step = container.querySelector(".sequence-step")!;
    expect(step.classList.contains("visualized")).toBeFalsy();
    rerender(<AllSteps {...p} visualized={p.sequence.uuid} />);
    expect(step.classList.contains("visualized")).toBeTruthy();
    fireEvent.mouseEnter(step);
    fireEvent.mouseLeave(step);
    expect(p.dispatch).not.toHaveBeenCalled();
  });

  it("shares step hover with a linked map", () => {
    const designer = jest.spyOn(Path, "inDesigner").mockReturnValue(true);
    const p = fakeProps();
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    const config = fakeWebAppConfig();
    config.body.three_d_garden = false;
    p.resources = buildResourceIndex([config]).index;
    p.visualized = p.sequence.uuid;
    p.sequence.body.body = [1000, 500].map(milliseconds =>
      ({ kind: "wait", args: { milliseconds } }));
    p.sequence.body.body.map(step => maybeTagStep(step));
    p.hoveredStep = getStepTag(p.sequence.body.body[1]);
    const { container } = render(<AllSteps {...p} />);
    const steps = container.querySelectorAll(".sequence-step");
    expect(steps[1].classList.contains("hovered")).toEqual(true);
    fireEvent.mouseEnter(steps[0]);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.HOVER_SEQUENCE_STEP, payload: getStepTag(p.sequence.body.body[0]),
    });
    fireEvent.mouseLeave(steps[0]);
    designer.mockRestore();
    expect(dispatch).toHaveBeenLastCalledWith({
      type: Actions.HOVER_SEQUENCE_STEP, payload: undefined,
    });
  });

  it("doesn't display hover highlight", () => {
    const p = fakeProps();
    p.visualized = undefined;
    p.sequence.body.body = [{ kind: "wait", args: { milliseconds: 0 } }];
    p.sequence.body.body.map(step => maybeTagStep(step));
    p.hoveredStep = getStepTag(p.sequence.body.body[0]);
    const { container } = render(<AllSteps {...p} />);
    expect(container.innerHTML).not.toContain("hovered");
  });
});
