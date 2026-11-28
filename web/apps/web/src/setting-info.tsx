// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { NoteButton } from "./help-button.tsx";

/** What a setting's or a key's What it is for says. */
export interface SettingInfoProps {
  /** The setting's or key's name in the person's words: the pop-up's title. */
  readonly label: string;
  /** Its name in the configuration (backupEveryHours), which an admin's config file uses. */
  readonly configName: string;
  /** What it is for, or, for a question not yet answered, the question (D184). */
  readonly description: string;
  /** Its default as a person reads it; undefined for a key or password, which has none. */
  readonly defaultText?: string | undefined;
}

/**
 * A setting's info button, ⓘ, and the What it is for it opens (D538 §1, pages-spec-3): the help
 * button's pop-up at it (NoteButton), as every ⓘ opens (the owner, 2026-11-28, the UI audit's
 * duplication finding 5), with nothing to press in it. Its title is the label; then the
 * description, the longer words where the catalogue has them, its name in the configuration and its
 * default. What puts a setting back to its default is the row's own Use the default
 * (server-settings.tsx; the owner, 2026-11-23, revamp question 16).
 */
export function SettingInfo(props: SettingInfoProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const detailsKey = `settings.details.${camelKey(props.configName)}`;
  const details = i18n.exists(detailsKey) ? t(detailsKey) : "";
  return (
    <NoteButton
      buttonLabel={t("settings.about", { key: props.label })}
      label={props.label}
      noteClassName="setting-info"
    >
      <strong className="help-note__title">{props.label}</strong>
      <p>{props.description}</p>
      {details === "" ? null : <p>{details}</p>}
      <p>
        {t("settings.configName")} <code>{props.configName}</code>
      </p>
      {props.defaultText === undefined ? null : (
        <p>{t("settings.defaultIs", { start: props.defaultText })}</p>
      )}
    </NoteButton>
  );
}
