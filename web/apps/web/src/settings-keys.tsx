// SPDX-License-Identifier: MPL-2.0

import "./settings.css";
import "./settings-words.ts";

import type { TFunction } from "i18next";
import { memo, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { PasswordField } from "./password-field.tsx";
import { useCommitsAsFocusLeaves, useSecretField } from "./secret-field.ts";
import { isArrivalRow } from "./setting-field.ts";
import { SettingInfo } from "./setting-info.tsx";
import { SettingLine } from "./setting-line.tsx";
import { shownSaveTold, StatusNote } from "./status-note.tsx";
import { settingLabel } from "./setting-values.ts";
import type { Secret } from "./server-secrets.ts";

/** What a secret is for, in the person's words: the catalogue's, or the server's for one it lacks. */
function secretDescription(t: TFunction, secret: Secret): string {
  return t(`settings.secretDescriptions.${camelKey(secret.name)}`, {
    defaultValue: secret.description,
  });
}

/** Whether a secret is set, in words: with its last characters where it has them, an API key's. */
function secretState(t: TFunction, secret: Secret): string {
  if (!secret.isSet) {
    return t("settings.secretUnset");
  }
  return secret.lastChars === undefined
    ? t("settings.secretSetNoLastChars")
    : t("settings.secretSet", { lastChars: secret.lastChars });
}

/**
 * Remove…, while a key is set: the irreversible confirm (ui.md rule 8), its focus on Cancel, given
 * back to Remove… as it closes.
 */
function RemoveKey(props: { readonly label: string; readonly onRemove: () => void }): JSX.Element {
  const { t } = useTranslation();
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setIsAsking(true);
        }}
      >
        {t("settings.removeKey")}
      </button>
      {isAsking ? (
        <ConfirmDialog
          question={t("settings.removeQuestion", { key: props.label })}
          consequence={t("settings.removeConsequence")}
          confirmLabel={t("settings.removeConfirm")}
          onConfirm={props.onRemove}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * A key's field for a new value, sent on Enter or as focus leaves it; leaving the field for its own
 * Show password button is not leaving it.
 */
function KeyField(props: {
  readonly label: string;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onCommit: () => void;
}): JSX.Element {
  const formRef = useRef<HTMLFormElement>(null);
  const { onCommit } = props;
  useCommitsAsFocusLeaves(formRef, onCommit);
  return (
    <form
      ref={formRef}
      className="settings__key-field"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onCommit();
      }}
    >
      <PasswordField
        label={props.label}
        value={props.text}
        onChange={props.onText}
        autoComplete="new-password"
      />
    </form>
  );
}

/** A heading's level: a key's row is a section of its own, or one beneath a service's heading. */
type HeadingLevel = "h2" | "h3";

/**
 * A secret the server makes itself (D836, the plan's answer 2.5): whether it is set and that the
 * server made it, never its characters, and nothing to change.
 */
function MadeByServerName(props: {
  readonly secret: Secret;
  readonly label: string;
  readonly heading: HeadingLevel;
  readonly headingId: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { secret, label } = props;
  const Heading = props.heading;
  return (
    <Heading className="settings__key-name" id={props.headingId}>
      {label}{" "}
      <span className="settings__secret-state">
        {secret.isSet ? t("settings.secretSetNoLastChars") : t("settings.secretUnset")},{" "}
        {t("settings.madeByServer")}
      </span>
    </Heading>
  );
}

/** Under a key's field: why it must be entered again, and how its last change went. */
function KeyNotes(props: {
  readonly secret: Secret;
  readonly problem: string;
  readonly isSaved: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      {props.secret.needsReentry ? (
        <StatusNote told={{ kind: "problem", text: t("settings.secretReentry") }} />
      ) : null}
      <StatusNote told={shownSaveTold(t, props.problem, props.isSaved)} />
    </>
  );
}

/**
 * One key's row (pages-spec-3): its label and whether it is set, an API key's last four; a field for
 * a new value, never showing what is set; why it must be entered again; how its last change went;
 * its info button, with no default; and Remove… while it is set. One the server makes itself shows
 * only whether it is set (MadeByServerName). Drawn as every setting is (SettingLine, D844).
 */
const KeyRow = memo(function KeyRow(props: {
  readonly secret: Secret;
  /** Its heading's level, h2 unless said. */
  readonly heading?: HeadingLevel | undefined;
  /** Why the server refused this key's last change; "" when it did not. */
  readonly problem: string;
  /** Whether its last change was saved, so it says so. */
  readonly isSaved: boolean;
  readonly isArrival: boolean;
  readonly onSave: (name: string, value: string) => void;
  readonly onRemove: (name: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { secret, onRemove } = props;
  const { text, setText, commit } = useSecretField(secret.name, props.onSave);
  const label = settingLabel(t, "secretLabels", secret.name);
  const headingId = `secret-${secret.name}`;
  const Heading = props.heading ?? "h2";
  const info = (
    <SettingInfo
      label={label}
      configName={secret.name}
      description={secretDescription(t, secret)}
    />
  );
  const line = { labelledBy: headingId, isArrival: props.isArrival, info };
  if (secret.isMadeByServer) {
    return (
      <SettingLine
        {...line}
        control={
          <MadeByServerName secret={secret} label={label} heading={Heading} headingId={headingId} />
        }
      />
    );
  }
  return (
    <SettingLine
      {...line}
      control={
        <>
          <Heading className="settings__key-name" id={headingId}>
            {label} <span className="settings__secret-state">{secretState(t, secret)}</span>
          </Heading>
          <KeyField label={t("settings.newValue")} text={text} onText={setText} onCommit={commit} />
        </>
      }
      notes={<KeyNotes secret={secret} problem={props.problem} isSaved={props.isSaved} />}
      action={
        secret.isSet ? (
          <RemoveKey
            label={label}
            onRemove={() => {
              onRemove(secret.name);
            }}
          />
        ) : undefined
      }
    />
  );
});

/** The keys and passwords, each set, replaced or removed, never shown, in the order given. */
export function KeysView(props: {
  readonly secrets: readonly Secret[];
  /** Their headings' level, h2 unless said: h3 beneath a service's heading. */
  readonly heading?: HeadingLevel;
  /** The key the page's address names, where focus arrives. */
  readonly arrival?: string | undefined;
  /** Why the server refused a key's last change, by name. */
  readonly problems: ReadonlyMap<string, string>;
  /** The keys whose last change was saved, which say so. */
  readonly saved?: ReadonlySet<string> | undefined;
  readonly onSave: (name: string, value: string) => void;
  readonly onRemove: (name: string) => void;
}): JSX.Element {
  return (
    <>
      {props.secrets.map((secret, index) => (
        <KeyRow
          key={secret.name}
          secret={secret}
          heading={props.heading}
          problem={props.problems.get(secret.name) ?? ""}
          isSaved={props.saved?.has(secret.name) ?? false}
          isArrival={isArrivalRow(props.arrival, secret.name, index)}
          onSave={props.onSave}
          onRemove={props.onRemove}
        />
      ))}
    </>
  );
}
