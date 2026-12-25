// SPDX-License-Identifier: MPL-2.0

import "./settings.css";
import "./settings-words.ts";

import { memo, useCallback, useMemo, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { Field } from "./field.tsx";
import { isArrivalRow, useFocusKeptAtTheDefault, useSavedField } from "./setting-field.ts";
import type { SettingsSection } from "./settings-pages.ts";
import { SettingInfo } from "./setting-info.tsx";
import { SettingLine } from "./setting-line.tsx";
import { shownSaveTold, StatusNote } from "./status-note.tsx";
import { Stepper } from "./stepper.tsx";
import { Switch } from "./switch.tsx";
import {
  isStepped,
  parseSettingText,
  settingDescription,
  settingLabel,
  settingText,
  startText,
  type RangedSetting,
  type Setting,
  type SettingValue,
} from "./setting-values.ts";

/** The part of Settings a setting is listed in. */
type Section = SettingsSection;

/** An on-or-off setting's Switch, saving at once; a question not yet answered says so (D184). */
function SettingSwitch(props: {
  readonly setting: Setting;
  readonly label: string;
  readonly onSave: (key: string, value: SettingValue) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { setting } = props;
  return (
    <Switch
      label={props.label}
      status={setting.value === null ? t("settings.unanswered") : undefined}
      isOn={setting.value === true}
      onSwitch={(isOn) => {
        props.onSave(setting.key, isOn);
      }}
    />
  );
}

/** A whole number's Stepper (isStepped), saving at each step and at a number typed. */
function SettingStepper(props: {
  readonly setting: RangedSetting;
  readonly value: number;
  readonly label: string;
  readonly onSave: (key: string, value: SettingValue) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { setting, label } = props;
  return (
    <Stepper
      label={label}
      fieldLabel={t("settings.stepperField", {
        label,
        min: setting.minimum,
        max: setting.maximum,
      })}
      valueText={t("settings.stepperValue", { label, value: props.value })}
      value={props.value}
      min={setting.minimum}
      max={setting.maximum}
      step={1}
      // The label carries the unit, "(hours)", in the catalogue's words.
      unit=""
      stepDownLabel={t("settings.stepperLess", { label })}
      stepUpLabel={t("settings.stepperMore", { label })}
      onChange={(value) => {
        props.onSave(setting.key, value);
      }}
    />
  );
}

/**
 * A text setting's Field: typing is saved on Enter or on leaving the field. Nothing is saved as the
 * page closes (D538 §9).
 */
function SettingTextField(props: {
  readonly setting: Setting;
  readonly label: string;
  readonly onSave: (key: string, value: SettingValue) => void;
}): JSX.Element {
  const { setting, onSave } = props;
  const { key, kind } = setting;
  const save = useCallback(
    (text: string): void => {
      onSave(key, parseSettingText(kind, text));
    },
    [onSave, key, kind],
  );
  const { text, setText, commit } = useSavedField(settingText(setting.value), save);
  return (
    <form
      className="setting-line__field"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <Field label={props.label}>
        {(control) => (
          <input
            {...control}
            type="text"
            // A whole number the server sent no bounds for, which it sends for every one, is typed
            // here on a number pad, never in the browser's number field.
            inputMode={setting.kind === "integer" ? "numeric" : undefined}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
            onBlur={() => {
              commit();
            }}
          />
        )}
      </Field>
    </form>
  );
}

/**
 * A setting's control, by its kind: a Switch, a Stepper, or a Field. The UI gallery draws a wide
 * whole number's Stepper with it, as Settings does (ui-gallery-forms.tsx).
 */
export function SettingControl(props: {
  readonly setting: Setting;
  readonly label: string;
  readonly onSave: (key: string, value: SettingValue) => void;
}): JSX.Element {
  const { setting } = props;
  if (setting.kind === "bool") {
    return <SettingSwitch {...props} />;
  }
  if (isStepped(setting) && typeof setting.value === "number") {
    return <SettingStepper {...props} setting={setting} value={setting.value} />;
  }
  return <SettingTextField {...props} />;
}

/**
 * A setting shown in a larger unit than the one it is kept in, the short page's sign-in lapse in days
 * where it is kept in hours (the plan's answer 2.2, D836): its label's key, naming the unit, and how
 * many of the kept unit make one shown.
 */
export interface SettingScale {
  readonly label: string;
  readonly storedUnitsPerShownUnit: number;
}

/** The setting in the larger unit: its value and start rounded, its bounds kept inside its own. */
function scaledSetting(setting: Setting, storedUnitsPerShownUnit: number): Setting {
  const shown = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value / storedUnitsPerShownUnit) : value;
  return {
    ...setting,
    value: shown(setting.value),
    startingValue: shown(setting.startingValue),
    ...(setting.minimum === undefined
      ? {}
      : { minimum: Math.ceil(setting.minimum / storedUnitsPerShownUnit) }),
    ...(setting.maximum === undefined
      ? {}
      : { maximum: Math.floor(setting.maximum / storedUnitsPerShownUnit) }),
  };
}

/** The setting in the unit it is shown in, and what saves a value shown in that unit. */
function useScaled(
  kept: Setting,
  scale: SettingScale | undefined,
  onSave: (key: string, value: SettingValue) => void,
): { setting: Setting; save: (key: string, value: SettingValue) => void } {
  const setting = useMemo(
    () => (scale === undefined ? kept : scaledSetting(kept, scale.storedUnitsPerShownUnit)),
    [kept, scale],
  );
  const save = useCallback(
    (key: string, value: SettingValue): void => {
      onSave(
        key,
        scale !== undefined && typeof value === "number"
          ? value * scale.storedUnitsPerShownUnit
          : value,
      );
    },
    [onSave, scale],
  );
  return { setting, save };
}

/** A number or text not yet answered says so; a switch says so itself (SettingSwitch). */
function UnansweredLine(props: { readonly setting: Setting }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.setting.value !== null || props.setting.kind === "bool") {
    return null;
  }
  return <p className="settings__unanswered">{t("settings.unansweredLine")}</p>;
}

/**
 * One setting's line (D538 §1, pages-spec-3, D844): its control, labelled in plain words, the raw
 * key left to What it is for; its info button; then how its last change went, "Saved" or the refusal. A
 * change is saved without a button (the owner, 2026-11-04, Q5; 2026-11-22): a switch and a stepper
 * as they change, typing on Enter or on leaving the field. The row the page's address names is where
 * focus arrives.
 */
const SettingRow = memo(function SettingRow(props: {
  readonly setting: Setting;
  /** The unit it is shown in where that is not the one it is kept in: undefined, the one it is kept in. */
  readonly scale?: SettingScale | undefined;
  /** Why the server refused this setting's last change; "" when it did not. */
  readonly problem: string;
  /** Whether its last change was saved, so it says so. */
  readonly isSaved: boolean;
  readonly isArrival: boolean;
  readonly onSave: (key: string, value: SettingValue) => void;
  readonly onReset: (key: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { onReset, scale } = props;
  const { setting, save } = useScaled(props.setting, scale, props.onSave);
  const label = scale === undefined ? settingLabel(t, "labels", setting.key) : t(scale.label);
  const start = startText(t, setting.startingValue);
  const rowRef = useRef<HTMLDivElement>(null);
  useFocusKeptAtTheDefault(rowRef, setting.isModified);
  // Where focus arrives, as the list decided it (isArrivalRow), passed on unchanged.
  const line = { lineRef: rowRef, id: `setting-${setting.key}`, isArrival: props.isArrival };
  return (
    <SettingLine
      {...line}
      control={<SettingControl setting={setting} label={label} onSave={save} />}
      info={
        <SettingInfo
          label={label}
          configName={setting.key}
          description={setting.question ?? settingDescription(t, setting)}
          defaultText={start}
        />
      }
      notes={
        <>
          <UnansweredLine setting={setting} />
          <StatusNote told={shownSaveTold(t, props.problem, props.isSaved)} />
        </>
      }
      action={
        setting.isModified ? (
          <ConfirmButton
            label={t("settings.useDefault")}
            labelForReader={t("settings.useDefaultFor", { label })}
            question={t("settings.resetQuestion", { label })}
            consequence={t("settings.resetConsequence", {
              value: startText(t, setting.value),
              start,
            })}
            confirmLabel={t("settings.useDefault")}
            isHarmless
            onConfirm={() => {
              onReset(setting.key);
            }}
          />
        ) : undefined
      }
    />
  );
});

/**
 * The keys of the remote access settings whose home is Network, which sets the address in the home
 * by its own request (pages-spec-3), and asks before an admin away turns administering from away off
 * (D860 §4): the section's page leads there in their place.
 */
export const networkSettingKeys: ReadonlySet<string> = new Set([
  "addressAtHome",
  "addressAtHomeLearnedFrom",
  "shouldAdministerFromAway",
]);

/** A section's settings, by key, the address in the home left to Network. */
function sectionSettings(settings: readonly Setting[], section: Section): readonly Setting[] {
  return [...settings]
    .filter((setting) => setting.section === section && !networkSettingKeys.has(setting.key))
    .sort((first, second) => first.key.localeCompare(second.key));
}

/** What a list of settings' rows is given: each one's refusal and "Saved", and what saves it. */
interface RowsProps {
  /**
   * The setting the page's address names, where focus arrives; undefined, focus arrives on the first
   * setting shown, so a remote's first press acts on a setting (the owner, 2026-11-23, revamp
   * question 20); "", on none of these.
   */
  readonly arrival?: string | undefined;
  /** Why the server refused a setting's last change, by key. */
  readonly problems: ReadonlyMap<string, string>;
  /** The settings whose last change was saved, which say so. */
  readonly saved?: ReadonlySet<string> | undefined;
  readonly onSave: (key: string, value: SettingValue) => void;
  readonly onReset: (key: string) => void;
}

/** Settings one to a row (D200, D538 §11), in the order given, each in its unit where scales names one. */
export function SettingRowsView(
  props: RowsProps & {
    readonly settings: readonly Setting[];
    readonly scales?: ReadonlyMap<string, SettingScale>;
  },
): JSX.Element {
  return (
    <>
      {props.settings.map((setting, index) => (
        <SettingRow
          key={setting.key}
          setting={setting}
          scale={props.scales?.get(setting.key)}
          problem={props.problems.get(setting.key) ?? ""}
          isSaved={props.saved?.has(setting.key) ?? false}
          isArrival={isArrivalRow(props.arrival, setting.key, index)}
          onSave={props.onSave}
          onReset={props.onReset}
        />
      ))}
    </>
  );
}

/** One section's settings, one to a row, every one of them (D836). */
export function SectionSettingsView(
  props: RowsProps & { readonly settings: readonly Setting[]; readonly section: Section },
): JSX.Element {
  return <SettingRowsView {...props} settings={sectionSettings(props.settings, props.section)} />;
}
