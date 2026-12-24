import axios from "axios";
import { detectLanguage } from "../i18n";
import { FilePath } from "../internal_urls";

describe("detectLanguage()", () => {
  it("uses the bundled English translations without a request", async () => {
    const get = jest.spyOn(axios, "get");
    const config = await detectLanguage("en-US");
    expect(config.lng).toEqual("en");
    expect(config.resources?.en.translation).toEqual({});
    expect(get).not.toHaveBeenCalled();
  });

  it("defaults to the browser language", async () => {
    jest.spyOn(axios, "get").mockResolvedValue({ data: {} });
    const config = await detectLanguage();
    expect(config.lng).toEqual(navigator.language.slice(0, 2));
  });

  it("loads and merges a regional language in one request", async () => {
    const get = jest.spyOn(axios, "get").mockResolvedValue({
      data: {
        translated: { Plants: "Plantes" },
        untranslated: { Log: "Log" },
        other_translations: { "Save.": "Enregistrer." },
      },
    });
    const config = await detectLanguage("fr-CA");
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(FilePath.language("fr"));
    expect(config).toEqual({
      lng: "fr",
      nsSeparator: false,
      keySeparator: false,
      resources: {
        fr: { translation: {
          Plants: "Plantes", Log: "Log", "Save.": "Enregistrer.",
        } },
      },
    });
  });

  it("uses English when the translation file is unavailable", async () => {
    const get = jest.spyOn(axios, "get").mockRejectedValue(new Error("offline"));
    const config = await detectLanguage("de");
    expect(get).toHaveBeenCalledTimes(1);
    expect(config.lng).toEqual("en");
    expect(config.resources?.en.translation).toEqual({});
  });
});
