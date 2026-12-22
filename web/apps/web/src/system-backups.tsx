// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import "./system.css";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useBackupMaking, useBackupsRead, type Backups } from "./backups.ts";
import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { i18n } from "./i18n.ts";
import { byteSizeText } from "./number-text.ts";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * Backing the server up from the System page (D242 §5): the backups there are, newest first, and
 * asking for one now, a job, with secret.key in it only when the admin asks, for moving to another
 * machine. The server also makes one on its own each day, never with the key (D243 §11).
 */
export function SystemBackups(): JSX.Element {
  const { t } = useTranslation();
  const [backups, reload] = useBackupsRead();
  const [isAsked, setIsAsked] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  return (
    <section aria-labelledby="system-backups">
      <div className="system__heading-row">
        <h2 id="system-backups">{t("system.backups.heading")}</h2>
        <button
          type="button"
          onClick={() => {
            setIsAsking(true);
          }}
        >
          {t("system.backups.make")}
        </button>
      </div>
      <p>{t("system.backups.what")}</p>
      {isAsking ? (
        <AskForBackup
          onAsked={() => {
            setIsAsking(false);
            setIsAsked(true);
            reload();
          }}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
      {isAsked ? <output>{t("system.backups.asked")}</output> : null}
      <Loaded resource={backups} render={(value) => <BackupList backups={value} />} />
    </section>
  );
}

/**
 * The dialog "Back up now" opens (the owner, 2026-11-04): whether to put the server's keys in the
 * backup, and the request. Making a backup is not dangerous, so focus arrives on its first field
 * (D421). It closes once the backup is asked for; a refusal is said in it, and it stays.
 */
function AskForBackup(props: {
  readonly onAsked: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const {
    isBusy,
    problem,
    makeBackup: askForBackup,
  } = useBackupMaking((cause) => problemText(t, cause));
  const [shouldIncludeKey, setShouldIncludeKey] = useState(false);
  const makeBackup = (): void => {
    askForBackup(shouldIncludeKey, props.onAsked);
  };
  return (
    <ModalDialog
      label={t("system.backups.make")}
      heading={t("system.backups.make")}
      isWide
      onClose={props.onClose}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {t("dialog.cancel")}
          </button>
          {/* Its main action, where focus arrives, not the box above it (dialogs-spec). */}
          <button type="button" disabled={isBusy} {...arrivalMark} onClick={makeBackup}>
            {t("system.backups.create")}
          </button>
        </>
      }
    >
      <label>
        <input
          type="checkbox"
          checked={shouldIncludeKey}
          onChange={(event) => {
            setShouldIncludeKey(event.currentTarget.checked);
          }}
        />{" "}
        {t("system.backups.includeKey")}
      </label>
      {shouldIncludeKey ? <p>{t("system.backups.includeKeyWarning")}</p> : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </ModalDialog>
  );
}

/**
 * The backups directory, newest first, folded under their count, and where it is; and, when each
 * backup is also copied with the keys to a folder outside the server (Windows, D595 §8), that folder
 * and, first, why the last copy failed, while it did.
 */
function BackupList(props: { readonly backups: Backups }): JSX.Element {
  const { t } = useTranslation();
  const listed = props.backups.backups ?? [];
  const copiesDirectory = props.backups.copiesDirectory ?? "";
  const lastCopyFailure = props.backups.lastCopyFailure ?? "";
  return (
    <>
      {copiesDirectory === "" || lastCopyFailure === "" ? null : (
        <StatusNote
          told={{
            kind: "problem",
            text: t("system.backups.copyFailed", { reason: lastCopyFailure }),
            isFromBefore: true,
          }}
        />
      )}
      <p>{t("system.backups.where", { directory: props.backups.directory })}</p>
      {copiesDirectory === "" ? null : (
        <p>{t("system.backups.copies", { folder: copiesDirectory })}</p>
      )}
      {listed.length === 0 ? (
        <p>{t("system.backups.none")}</p>
      ) : (
        <details className="system__fold">
          <summary>{t("system.backups.list", { count: listed.length })}</summary>
          <ul>
            {listed.map((backup) => (
              <li key={backup.name}>
                {t("system.backups.backup", {
                  name: backup.name,
                  size: byteSizeText(backup.sizeBytes, i18n.language),
                  at: dateTimeText(backup.madeAtMs, i18n.language),
                })}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
