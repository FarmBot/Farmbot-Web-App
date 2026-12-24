import { uniq } from "lodash";
import { fakeWizardStepResult } from "../../__test_support__/fake_state/resources";
import { BooleanSetting } from "../../session_keys";
import {
  setupProgress, setupProgressString,
  WizardStepSlug, WIZARD_SECTIONS, WIZARD_STEPS, WIZARD_STEP_SLUGS,
} from "../data";

describe("setupProgressString()", () => {
  it("counts the steps for the selected hardware", () => {
    for (const firmwareHardware of ["express_k11", "farmduino_k16"] as const) {
      const props = { firmwareHardware, getConfigValue: () => true };
      const results = WIZARD_STEPS(props).map(step => {
        const result = fakeWizardStepResult();
        result.body.slug = step.slug;
        result.body.answer = true;
        return result;
      });
      expect(setupProgressString(results, props)).toEqual("100%");
    }
  });

  it("returns correct progress", () => {
    const result0 = fakeWizardStepResult();
    result0.body.answer = undefined;
    const result1 = fakeWizardStepResult();
    result1.body.answer = true;
    result1.body.slug = WizardStepSlug.intro;
    const results = [result0, result1];
    const progressString = setupProgressString(results, {
      firmwareHardware: "arduino",
    });
    expect(progressString).toMatch(/^\d+%$/);
    expect(progressString).not.toEqual("100%");
    expect(setupProgress(results, { firmwareHardware: "arduino" }))
      .toBeGreaterThan(0);
  });

  it("only counts each answered step of the current list once", () => {
    const results = WIZARD_STEP_SLUGS({ firmwareHardware: "farmduino_k17" })
      .map(slug => {
        const result = fakeWizardStepResult();
        result.body.slug = slug;
        result.body.answer = true;
        return result;
      });
    const duplicate = fakeWizardStepResult();
    duplicate.body.slug = WizardStepSlug.intro;
    duplicate.body.answer = true;
    results.push(duplicate);
    expect(setupProgress(results, { firmwareHardware: "farmduino_k17" }))
      .toEqual(100);
    expect(setupProgress(results, { firmwareHardware: "express_k11" }))
      .toEqual(100);
  });

  it("uses the displayed answer when duplicate results disagree", () => {
    const earlier = fakeWizardStepResult();
    earlier.body.slug = WizardStepSlug.intro;
    earlier.body.answer = true;
    const latest = fakeWizardStepResult();
    latest.body.slug = earlier.body.slug;
    expect(setupProgress([earlier, latest], { firmwareHardware: "arduino" }))
      .toEqual(0);
  });

  it("doesn't count steps missing from the current list", () => {
    const expressSlugs: string[] =
      WIZARD_STEP_SLUGS({ firmwareHardware: "express_k11" });
    const results = WIZARD_STEP_SLUGS({ firmwareHardware: "farmduino_k17" })
      .filter(slug => slug != WizardStepSlug.intro)
      .map(slug => {
        const result = fakeWizardStepResult();
        result.body.slug = slug;
        result.body.answer = true;
        return result;
      });
    const expected = Math.round(
      (expressSlugs.length - 1) / expressSlugs.length * 100);
    expect(setupProgress(results, { firmwareHardware: "express_k11" }))
      .toEqual(expected);
  });
});

describe("data check", () => {
  it("lists all steps in section order", () => {
    const slugs = Object.values(WizardStepSlug);
    const props = {
      firmwareHardware: "farmduino_k16" as const,
      getConfigValue: () => true,
    };
    const stepSlugs = WIZARD_SECTIONS(props)
      .flatMap(section => section.steps.map(step => step.slug));
    expect(stepSlugs).toEqual(WIZARD_STEPS(props).map(step => step.slug));
    expect(uniq(stepSlugs).length).toEqual(stepSlugs.length);
    expect(slugs.length).toEqual(stepSlugs.length);
  });

  it("has fewer steps for genesis v1.8", () => {
    const genesisV16 = WIZARD_STEPS({
      firmwareHardware: "farmduino_k16",
    });
    const genesisV18 = WIZARD_STEPS({
      firmwareHardware: "farmduino_k18",
    });
    expect(genesisV18.length).toBeLessThan(genesisV16.length);
  });

  it("has fewer steps for express v1.0", () => {
    const steps = WIZARD_STEPS({
      firmwareHardware: undefined,
    });
    const expressSteps = WIZARD_STEPS({
      firmwareHardware: "express_k10",
    });
    expect(expressSteps.length).toBeLessThan(steps.length);
  });

  it("has fewer steps for express v1.1", () => {
    const steps = WIZARD_STEPS({
      firmwareHardware: undefined,
    });
    const expressSteps = WIZARD_STEPS({
      firmwareHardware: "express_k11",
    });
    expect(expressSteps.length).toBeLessThan(steps.length);
  });

  it("has the correct number of sections for express", () => {
    const sections = WIZARD_SECTIONS({
      firmwareHardware: undefined,
    });
    const expressSections = WIZARD_SECTIONS({
      firmwareHardware: "express_k10",
    });
    expect(expressSections.length).toEqual(sections.length - 1);
  });

  it("uses camera selection outcome for 3D map orientation", () => {
    const steps = WIZARD_STEPS({
      firmwareHardware: "farmduino_k18",
      getConfigValue: key => key == BooleanSetting.three_d_garden,
    });
    const mapOrientation = steps.find(step =>
      step.slug == WizardStepSlug.mapOrientation);
    expect(mapOrientation?.outcomes.map(outcome => outcome.slug))
      .toEqual(["cameraSelection"]);
  });

  it("keeps 2D map orientation outcomes when 3D is disabled", () => {
    const steps = WIZARD_STEPS({
      firmwareHardware: "farmduino_k18",
      getConfigValue: () => false,
    });
    const mapOrientation = steps.find(step =>
      step.slug == WizardStepSlug.mapOrientation);
    expect(mapOrientation?.outcomes.map(outcome => outcome.slug))
      .toEqual(["rotated", "incorrectOrigin"]);
  });
});
