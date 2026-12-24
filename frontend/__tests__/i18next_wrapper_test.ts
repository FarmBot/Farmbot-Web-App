import i18next from "i18next";
import { t } from "../i18next_wrapper";
import { interpolate } from "../__test_support__/mock_i18next";

describe("interpolate()", () => {
  it("interpolates translation values", () => {
    expect(interpolate("Plant {{ crop }} on {{axis}}", {
      crop: "Carrot",
      axis: "X",
    })).toEqual("Plant Carrot on X");
  });

  it("throws when an interpolation value is missing", () => {
    expect(() => interpolate("Move along the {{ axis }} axis"))
      .toThrow("Missing interpolation value: axis");
  });

  it("returns an empty string for undefined text", () => {
    expect(interpolate(undefined)).toEqual("");
  });
});

describe("t()", () => {
  const { language, store, isInitialized } = i18next;

  beforeEach(() => { i18next.store = structuredClone(store); });
  afterEach(() => {
    Object.assign(i18next, { language, store, isInitialized });
    jest.restoreAllMocks();
  });

  it("interpolates each call with its own values", () => {
    expect(t("Plant {{crop}}", { crop: "Beet" })).toEqual("Plant Beet");
    expect(t("Plant {{crop}}", { crop: "Carrot" })).toEqual("Plant Carrot");
  });

  it("reuses labels only within the current language and store", () => {
    jest.spyOn(i18next, "t")
      .mockReturnValueOnce("Save")
      .mockReturnValueOnce("Guardar")
      .mockReturnValueOnce("Grabar");
    i18next.language = "en";
    expect(t("Save changes")).toEqual("Save");
    expect(t("Save changes")).toEqual("Save");
    i18next.language = "es";
    expect(t("Save changes")).toEqual("Guardar");
    i18next.store = structuredClone(store);
    expect(t("Save changes")).toEqual("Grabar");
  });

  it("reads the active translation after startup", () => {
    jest.spyOn(i18next, "t")
      .mockReturnValueOnce("")
      .mockReturnValueOnce("Iniciar");
    i18next.isInitialized = false;
    expect(t("Begin setup")).toEqual("");
    i18next.isInitialized = true;
    expect(t("Begin setup")).toEqual("Iniciar");
  });

  it("bounds the number of retained labels", () => {
    const translate = jest.spyOn(i18next, "t");
    for (let i = 0; i < 4100; i++) { t(`Label ${i}`); }
    translate.mockClear();
    expect(t("Label 4099")).toEqual("Label 4099");
    expect(translate).not.toHaveBeenCalled();
    expect(t("Label 0")).toEqual("Label 0");
    expect(translate).toHaveBeenCalledTimes(1);
  });
});
