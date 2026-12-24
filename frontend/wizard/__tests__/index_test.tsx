import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { SpecialStatus } from "farmbot";
import { bot } from "../../__test_support__/fake_state/bot";
import { fakeTimeSettings } from "../../__test_support__/fake_time_settings";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { mapStateToProps, RawSetupWizard as SetupWizard } from "../index";
import { SetupWizardProps } from "../interfaces";
import { fakeState } from "../../__test_support__/fake_state";
import { WizardStepSlug, WIZARD_STEP_SLUGS } from "../data";
import { BooleanSetting } from "../../session_keys";
import {
  fakeUser,
  fakeWebAppConfig, fakeWizardStepResult,
} from "../../__test_support__/fake_state/resources";
import * as wizardActions from "../actions";

let addOrUpdateWizardStepResultSpy: jest.SpyInstance;
let destroyAllWizardStepResultsSpy: jest.SpyInstance;
let completeSetupSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  addOrUpdateWizardStepResultSpy = jest.spyOn(wizardActions, "addOrUpdateWizardStepResult")
    .mockImplementation(jest.fn());
  destroyAllWizardStepResultsSpy = jest.spyOn(wizardActions, "destroyAllWizardStepResults")
    .mockImplementation(jest.fn());
  completeSetupSpy = jest.spyOn(wizardActions, "completeSetup")
    .mockImplementation(jest.fn());
});


describe("<SetupWizard />", () => {
  const fakeProps = (): SetupWizardProps => ({
    resources: buildResourceIndex([fakeDevice(), fakeUser()]).index,
    bot: bot,
    dispatch: jest.fn(() => Promise.resolve()),
    getConfigValue: jest.fn(),
    timeSettings: fakeTimeSettings(),
    firmwareHardware: undefined,
    wizardDataLoaded: true,
    wizardStepResults: [],
    device: fakeDevice(),
  });

  it("renders", () => {
    const p = fakeProps();
    p.device = undefined;
    render(<SetupWizard {...p} />);
    expect(screen.getByText("Setup")).toBeInTheDocument();
  });

  it("renders with results", () => {
    const p = fakeProps();
    const result = fakeWizardStepResult();
    result.body.slug = WizardStepSlug.intro;
    result.body.answer = true;
    p.wizardStepResults = [result];
    const { container } = render(<SetupWizard {...p} />);
    expect(container).toContainHTML("fa-check");
  });

  it("renders with negative results", () => {
    const p = fakeProps();
    const result = fakeWizardStepResult();
    result.body.slug = WizardStepSlug.intro;
    result.body.answer = false;
    p.wizardStepResults = [result];
    const { container } = render(<SetupWizard {...p} />);
    expect(container).toContainHTML("fa-times");
  });

  it("renders when complete", () => {
    const p = fakeProps();
    p.device && (p.device.body.setup_completed_at = "123");
    render(<SetupWizard {...p} />);
    expect(screen.getByText("Setup Complete!")).toBeInTheDocument();
  });

  it("resets setup", () => {
    const p = fakeProps();
    const result = fakeWizardStepResult();
    result.body.slug = "slug";
    p.wizardStepResults = [result];
    render(<SetupWizard {...p} />);
    const reset = screen.getByText("start over");
    fireEvent.click(reset);
    expect(destroyAllWizardStepResultsSpy).toHaveBeenCalledTimes(1);
  });

  it("opens and closes step", () => {
    const text = "What is your preferred language?";
    render(<SetupWizard {...fakeProps()} />);
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    const step = screen.getByText("Language");
    fireEvent.click(step);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(step);
  });

  it("updates data", async () => {
    render(<SetupWizard {...fakeProps()} />);
    expect(screen.getByText("Begin?")).toBeInTheDocument();
    const yes = screen.getByText("yes");
    await fireEvent.click(yes);
    expect(addOrUpdateWizardStepResultSpy).toHaveBeenCalledWith([],
      { answer: true, outcome: undefined, slug: "intro" });
  });

  const stepSlugs = WIZARD_STEP_SLUGS({ firmwareHardware: undefined });
  const answeredResults = (slugs: string[]) => slugs.map(slug => {
    const stepResult = fakeWizardStepResult();
    stepResult.body.answer = true;
    stepResult.body.slug = slug;
    return stepResult;
  });

  it("recovers an already answered setup after its data loads", () => {
    const p = fakeProps();
    p.wizardStepResults = answeredResults(stepSlugs);
    const { rerender } = render(<SetupWizard {...p} wizardDataLoaded={false} />);
    expect(completeSetupSpy).not.toHaveBeenCalled();
    rerender(<SetupWizard {...p} />);
    expect(completeSetupSpy).toHaveBeenCalledWith(p.device);
  });

  it("completes setup when the last answer is saved", async () => {
    const p = fakeProps();
    p.wizardStepResults = answeredResults(stepSlugs
      .filter(slug => slug != WizardStepSlug.toolsTour));
    const { rerender } = render(<SetupWizard {...p} />);
    const yes = screen.getByText("yes");
    await act(() => {
      fireEvent.click(yes);
      return Promise.resolve();
    });
    expect(addOrUpdateWizardStepResultSpy).toHaveBeenCalledWith(
      p.wizardStepResults,
      { answer: true, outcome: undefined, slug: WizardStepSlug.toolsTour });
    const [lastResult] = answeredResults([WizardStepSlug.toolsTour]);
    lastResult.specialStatus = SpecialStatus.SAVING;
    rerender(<SetupWizard {...p}
      wizardStepResults={[...p.wizardStepResults, lastResult]} />);
    expect(completeSetupSpy).not.toHaveBeenCalled();
    const savedResult = { ...lastResult, specialStatus: SpecialStatus.SAVED };
    rerender(<SetupWizard {...p}
      wizardStepResults={[...p.wizardStepResults, savedResult]} />);
    expect(completeSetupSpy).toHaveBeenCalledWith(p.device);
  });

  it("completes setup with extra results from other steps", () => {
    const p = fakeProps();
    p.wizardStepResults = answeredResults([...stepSlugs, "other", "other"]);
    render(<SetupWizard {...p} />);
    expect(completeSetupSpy).toHaveBeenCalled();
  });

  it("doesn't complete setup with unanswered steps", () => {
    const p = fakeProps();
    p.wizardStepResults = answeredResults([
      ...stepSlugs.filter(slug => slug != WizardStepSlug.intro), "other",
    ]);
    render(<SetupWizard {...p} />);
    expect(screen.getByText("Begin?")).toBeInTheDocument();
    expect(completeSetupSpy).not.toHaveBeenCalled();
  });

  it("doesn't complete setup with a failed save on another step", () => {
    const p = fakeProps();
    p.wizardStepResults = answeredResults(stepSlugs);
    const intro = p.wizardStepResults[0];
    intro.specialStatus = SpecialStatus.DIRTY;
    render(<SetupWizard {...p} />);
    expect(completeSetupSpy).not.toHaveBeenCalled();
  });

  it("doesn't complete setup when the displayed duplicate answer is no", () => {
    const p = fakeProps();
    const duplicate = fakeWizardStepResult();
    duplicate.body.slug = WizardStepSlug.intro;
    p.wizardStepResults = [...answeredResults(stepSlugs), duplicate];
    render(<SetupWizard {...p} />);
    expect(screen.getByText("Begin?")).toBeInTheDocument();
    expect(completeSetupSpy).not.toHaveBeenCalled();
  });
});

describe("mapStateToProps()", () => {
  it("returns props", () => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.xy_swap = false;
    state.resources = buildResourceIndex([config]);
    const props = mapStateToProps(state);
    expect(props.bot.stepSize).toEqual(100);
    expect(props.getConfigValue(BooleanSetting.xy_swap)).toEqual(false);
  });

  it("waits for the model configuration and results", () => {
    const state = fakeState();
    state.resources.loaded = ["FbosConfig"];
    expect(mapStateToProps(state).wizardDataLoaded).toBe(false);
    state.resources.loaded = ["WizardStepResult"];
    expect(mapStateToProps(state).wizardDataLoaded).toBe(false);
    state.resources.loaded.push("FbosConfig");
    expect(mapStateToProps(state).wizardDataLoaded).toBe(true);
  });
});
