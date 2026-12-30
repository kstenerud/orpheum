// SPDX-License-Identifier: MPL-2.0

import "./restore-words.ts";
import "./restore-question.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { i18n } from "./i18n.ts";
import { PasswordField } from "./password-field.tsx";
import type { RestoreCheck } from "./restore-calls.ts";
import {
  keysPasswordName,
  ownPasswordName,
  type ChosenBackup,
  type RestoreFields,
  type RestoreRefused,
} from "./restore-flow.ts";
import { restoreLines } from "./restore-lines.ts";
import { StatusNote } from "./status-note.tsx";

/**
 * "Restore this backup?" (file-picker.md §9.1): the one question, a ConfirmDialog, wide, starting
 * on Cancel, told to a screen reader by its consequence alone, and busy while Restore is asked. Its
 * lines (restore-lines.ts) say the backup, who made it, its keys, what it brings back and what
 * happens; then the backups password where the keys are sealed, with its tick, and the admin's own
 * password, where adminName is given: a new server has no admin to ask it of (§9.4).
 *
 * **An exception to ui.md rule 6's one field in a confirm**, written here as the plan asks: it holds
 * two passwords, as the owner asked for exactly one confirmation of a restore, and a stray press
 * outside would lose both; so a press outside, Escape or Back while Restore is asked does nothing
 * (ConfirmDialog's isBusy). A wrong password is said at its field, the question kept.
 */
export function RestoreQuestion(props: {
  readonly backup: ChosenBackup;
  readonly check: RestoreCheck;
  readonly isSending: boolean;
  readonly refused: RestoreRefused;
  /** The admin whose own password is asked; undefined on a new server, which asks none. */
  readonly adminName: string | undefined;
  readonly fields: RestoreFields;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { check, refused } = props;
  return (
    <ConfirmDialog
      question={t("restore.question")}
      consequence={t("restore.consequence")}
      confirmLabel={t("restore.restore")}
      isBusy={props.isSending}
      hasFields
      isWide
      isDescribedByConsequence
      onConfirm={props.fields.submit}
      onClose={props.onClose}
    >
      <dl className="restore-question__lines">
        {restoreLines(t, i18n.language, { backup: props.backup, check }).map(([label, text]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <RestorePasswords
        adminName={props.adminName}
        isKeysAsked={check.needsKeysPassword}
        refused={refused}
        fields={props.fields}
      />
      {refused.other === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: refused.other }} />
      )}
    </ConfirmDialog>
  );
}

/** The backups password where the keys are sealed, the tick to restore without it, and its cost. */
function KeysPassword(props: {
  readonly refused: RestoreRefused;
  readonly fields: RestoreFields;
}): JSX.Element {
  const { t } = useTranslation();
  const { fields } = props;
  return (
    <>
      <PasswordField
        label={t("restore.keysPassword")}
        hint={t("restore.keysPasswordHint")}
        name={keysPasswordName}
        autoComplete="off"
        isOptional={fields.isWithoutKeys}
        error={props.refused.keysPassword}
        value={fields.keysPassword}
        onChange={fields.setKeysPassword}
        onKeyDown={fields.onKeyDown}
      />
      <p>
        <label>
          <input
            type="checkbox"
            checked={fields.isWithoutKeys}
            onChange={(event) => {
              fields.setIsWithoutKeys(event.target.checked);
            }}
          />{" "}
          {t("restore.withoutKeys")}
        </label>
      </p>
      {fields.isWithoutKeys ? <p>{t("restore.withoutKeysCost")}</p> : null}
    </>
  );
}

/**
 * The admin's own password, in a form a password manager knows: their name in a hidden username
 * beside it (current-password).
 */
function OwnPassword(props: {
  readonly adminName: string;
  readonly refused: RestoreRefused;
  readonly fields: RestoreFields;
}): JSX.Element {
  const { t } = useTranslation();
  const { fields } = props;
  return (
    <>
      <input
        className="restore-question__username"
        type="text"
        name="username"
        autoComplete="username"
        value={props.adminName}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
      />
      <PasswordField
        label={t("restore.ownPassword")}
        name={ownPasswordName}
        autoComplete="current-password"
        error={props.refused.ownPassword}
        value={fields.ownPassword}
        onChange={fields.setOwnPassword}
        onKeyDown={fields.onKeyDown}
      />
    </>
  );
}

/**
 * The question's passwords: the backups password under a name of its own, filled by no manager
 * (autocomplete off), with its tick and what it costs; then the admin's own, where adminName is given.
 */
function RestorePasswords(props: {
  readonly adminName: string | undefined;
  readonly isKeysAsked: boolean;
  readonly refused: RestoreRefused;
  readonly fields: RestoreFields;
}): JSX.Element {
  const { fields, refused } = props;
  return (
    <form
      className="restore-question__fields"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      {props.isKeysAsked ? <KeysPassword refused={refused} fields={fields} /> : null}
      {props.adminName === undefined ? null : (
        <OwnPassword adminName={props.adminName} refused={refused} fields={fields} />
      )}
    </form>
  );
}
