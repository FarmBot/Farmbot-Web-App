import axios from "axios";
import { InitOptions } from "i18next";
import { merge } from "lodash";
import { FilePath } from "./internal_urls";
import english from "../public/app-resources/languages/en.json";

type TranslationFile = { [cat: string]: { [key: string]: string } };

const config = (lng: string, data: TranslationFile): InitOptions => {
  const translation = merge({},
    data.translated, data.untranslated, data.other_translations);
  return {
    nsSeparator: false,
    keySeparator: false,
    lng,
    resources: { [lng]: { translation } },
  };
};

export const detectLanguage = async (language = navigator.language) => {
  const lang = language.slice(0, 2);
  if (lang == "en") { return config(lang, english); }
  try {
    const { data } = await axios.get<TranslationFile>(FilePath.language(lang));
    return config(lang, data);
  } catch {
    return config("en", english);
  }
};
