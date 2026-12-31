// SPDX-License-Identifier: MPL-2.0

import i18next, { type i18n as I18n } from "i18next";

import { en } from "./locales/en.ts";

/**
 * The receiver's translation layer (D895 §1): i18next as the web app sets it up (its `i18n.ts`),
 * from the bundled English, synchronously, with no React binding as the receiver builds its page by
 * hand. An untranslated key shows English rather than nothing (returnEmptyString off, as the web
 * app's).
 */
export const i18n: I18n = i18next.createInstance();

void i18n.init({
  resources: { en: { translation: en } },
  lng: "en",
  fallbackLng: "en",
  returnEmptyString: false,
  interpolation: { escapeValue: false }, // the page is built with textContent
  initAsync: false,
});
