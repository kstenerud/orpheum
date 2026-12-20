// SPDX-License-Identifier: MPL-2.0

/**
 * A server setting's value as Settings reads, labels, finds and parses it: the type the server sends,
 * its text in the person's words, and whether it is a Stepper (server-settings.tsx draws it).
 */

import "./settings-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import { camelKey } from "./catalogue-key.ts";

/** A server setting, with its value and its starting value. */
export type Setting = components["schemas"]["SettingBody"];

/** A setting's value, by its kind. */
export type SettingValue = string | number | boolean;

/** A setting's value as a person reads it. */
export function settingText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

/** The value a field's text means for a setting of this kind. */
export function parseSettingText(kind: Setting["kind"], text: string): SettingValue {
  if (kind === "bool") {
    return text === "true";
  }
  return kind === "integer" ? Number(text) : text;
}

/**
 * A setting's or a key's name in the person's words, the label of its control: the catalogue's, or
 * its key where the catalogue has none (ui-audit-2026-11-04.md §3, Settings).
 */
export function settingLabel(
  t: TFunction,
  catalogue: "labels" | "secretLabels",
  key: string,
): string {
  return t(`settings.${catalogue}.${camelKey(key)}`, { defaultValue: key });
}

/** What a setting is for, in the person's words: the catalogue's, or the server's for one it lacks. */
export function settingDescription(t: TFunction, setting: Setting): string {
  return t(`settings.descriptions.${camelKey(setting.key)}`, { defaultValue: setting.description });
}

/**
 * Whether a setting or key is found by every word of a search, in any of its texts: its label, its
 * key or its description.
 */
export function isFound(search: string, texts: readonly string[]): boolean {
  const words = search
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word !== "");
  const haystack = texts.join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** A whole-number setting with both its bounds, which the server sends for every one. */
export type RangedSetting = Setting & { readonly minimum: number; readonly maximum: number };

/**
 * Whether a setting is a Stepper: a whole number whose bounds the server sends, however far apart,
 * its step one (the server sends none). A number past a few steps is typed into the Stepper's field
 * (the owner, 2026-11-23: "The OS stepper component is inconsistent, so we can't use it. On phones
 * and on the fire TV it renders as a text box that accepts only numeric input"): no setting is the
 * browser's number field.
 */
export function isStepped(setting: Setting): setting is RangedSetting {
  return (
    setting.kind === "integer" && setting.minimum !== undefined && setting.maximum !== undefined
  );
}

/**
 * A starting value as a person reads it: on or off for a choice, nothing for empty text, and
 * unanswered for a question (D184), which empty text would not say.
 */
export function startText(t: TFunction, value: unknown): string {
  if (value === null) {
    return t("settings.unanswered");
  }
  if (typeof value === "boolean") {
    return value ? t("settings.on") : t("settings.off");
  }
  return value === "" ? t("settings.nothing") : settingText(value);
}
