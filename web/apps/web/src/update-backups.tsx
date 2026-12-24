// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";
import "./system.css";

import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { usePageAttention } from "./attention-list.tsx";
import { useBackupMaking, useBackupsRead, type Backups } from "./backups.ts";
import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { i18n } from "./i18n.ts";
import { byteSizeText } from "./number-text.ts";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { Section } from "./section.tsx";
import { SettingRowsView } from "./server-settings.tsx";
import { useServerSettings, useSettingChanges } from "./server-config.ts";
import type { Setting } from "./setting-values.ts";
import { StatusNote } from "./status-note.tsx";

/**
 * The backup settings, in the part's order: how often, with how old the newest may get beside it
 * (D835 §3), then the three kept counts (D305 §2).
 */
const backupKeys = [
  "backupEveryHours",
  "backupAgeWarningHours",
  "backupsKeptHourly",
  "backupsKeptDaily",
  "backupsKeptWeekly",
] as const;

/** What a request for a backup is: busy, and why it was refused when it was. */
interface BackupRequest {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Whether a backup was asked for, which the jobs list then shows. */
  readonly isAsked: boolean;
}

/**
 * Backups, on Updates and backups (D242 §5, K47): the newest the server made, Back up now, which asks
 * for one at once without the keys (D835 §4), the settings of how often and how many, where they
 * are, and Move to another machine, the backup with the server's keys behind its warning. Focus
 * arrives on Back up now where the address names the part (K11).
 */
export function UpdateBackups(props: { readonly isArrival: boolean }): JSX.Element {
  const { t } = useTranslation();
  const [backups, reload] = useBackupsRead();
  const isOld = usePageAttention("update").some((item) => item.kind === "backupOld");
  const [isAsked, setIsAsked] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const { isBusy, problem, makeBackup } = useBackupMaking((cause) => problemText(t, cause));
  const onAsked = (): void => {
    setIsAsked(true);
    reload();
  };
  return (
    <>
      <Loaded
        resource={backups}
        render={(value) => (
          <BackupsView
            backups={value}
            isOld={isOld}
            isArrival={props.isArrival}
            request={{ isBusy, problem, isAsked }}
            onBackUp={() => {
              makeBackup(false, onAsked);
            }}
            onMove={() => {
              setIsMoving(true);
            }}
            settings={<BackupSettings />}
          />
        )}
      />
      {isMoving ? (
        <MoveToAnotherMachine
          onAsked={() => {
            setIsMoving(false);
            onAsked();
          }}
          onClose={() => {
            setIsMoving(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The backup settings as loaded, one to a row, each saved as it changes. */
function BackupSettings(): JSX.Element {
  const settings = useServerSettings();
  return <Loaded resource={settings} render={(loaded) => <ChangingSettings loaded={loaded} />} />;
}

function ChangingSettings(props: { readonly loaded: readonly Setting[] }): JSX.Element {
  const changes = useSettingChanges(props.loaded);
  return (
    <SettingRowsView
      settings={backupKeys.flatMap((key) => changes.settings.filter((each) => each.key === key))}
      arrival=""
      problems={changes.problems}
      saved={changes.saved}
      onSave={changes.save}
      onReset={changes.reset}
    />
  );
}

/**
 * The Backups part for what the server listed, given, so the gallery draws its states: a copy that
 * failed first, then the newest backup, old where the server says so, or none yet.
 */
export function BackupsView(props: {
  readonly backups: Backups;
  /** Whether the server says the newest backup is old (backupOld, D835 §3). */
  readonly isOld: boolean;
  readonly isArrival: boolean;
  readonly request: BackupRequest;
  readonly onBackUp: () => void;
  readonly onMove: () => void;
  /** The backup settings' rows. */
  readonly settings: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { backups, request } = props;
  return (
    <Section
      heading={t("update.backups.heading")}
      actions={
        <button
          type="button"
          disabled={request.isBusy}
          {...(props.isArrival ? arrivalMark : {})}
          onClick={props.onBackUp}
        >
          {t("update.backups.make")}
        </button>
      }
    >
      <CopyFailed backups={backups} />
      <NewestBackup atMs={backups.lastBackupAtMs} isOld={props.isOld} />
      {request.isAsked ? <output>{t("update.backups.asked")}</output> : null}
      {request.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: request.problem }} />
      )}
      <p>{t("update.backups.what")}</p>
      <p>{t("update.backups.schedule")}</p>
      {props.settings}
      <p>{t("update.backups.stay")}</p>
      <BackupsKept backups={backups} />
      <p>
        <button type="button" onClick={props.onMove}>
          {t("update.backups.move")}
        </button>
      </p>
      <p>{t("update.backups.moveWhat")}</p>
    </Section>
  );
}

/**
 * Why the last copy to the copies folder failed (D595 §8), while it did and there is that folder: a
 * failure from before, said first. The admin's own page says the reason, which Needs attention does
 * not (K15).
 */
function CopyFailed(props: { readonly backups: Backups }): JSX.Element | null {
  const { t } = useTranslation();
  const copiesDirectory = props.backups.copiesDirectory ?? "";
  const lastCopyFailure = props.backups.lastCopyFailure ?? "";
  if (copiesDirectory === "" || lastCopyFailure === "") {
    return null;
  }
  return (
    <StatusNote
      told={{
        kind: "problem",
        text: t("update.backups.copyFailed", { reason: lastCopyFailure }),
        isFromBefore: true,
      }}
    />
  );
}

/** When the newest backup the server made was made, said as needing fixing when it is old; or none yet. */
function NewestBackup(props: {
  readonly atMs: number | undefined;
  readonly isOld: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  if (props.atMs === undefined) {
    return <p>{t("update.backups.none")}</p>;
  }
  const at = dateTimeText(props.atMs, i18n.language);
  return props.isOld ? (
    <p className="needs-fixing">{t("update.backups.old", { at })}</p>
  ) : (
    <p>{t("update.backups.last", { at })}</p>
  );
}

/**
 * Where the backups are, and, when each is also copied with the keys to a folder outside the server
 * (Windows, D595 §8), that folder; then the backups kept, newest first, folded under their count.
 */
function BackupsKept(props: { readonly backups: Backups }): JSX.Element {
  const { t } = useTranslation();
  const listed = props.backups.backups ?? [];
  const copiesDirectory = props.backups.copiesDirectory ?? "";
  return (
    <>
      <p>{t("update.backups.where", { directory: props.backups.directory })}</p>
      {copiesDirectory === "" ? null : (
        <p>{t("update.backups.copies", { folder: copiesDirectory })}</p>
      )}
      {listed.length === 0 ? null : (
        <details className="system__fold">
          <summary>{t("update.backups.list", { count: listed.length })}</summary>
          <ul>
            {listed.map((backup) => (
              <li key={backup.name}>
                {t("update.backups.backup", {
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

/**
 * Move to another machine (D835 §4): the dialog of the backup with the server's keys, its warning
 * first, then Create backup, its main action, where focus arrives (dialogs-spec). It closes once the
 * backup is asked for; a refusal is said in it, and it stays.
 */
function MoveToAnotherMachine(props: {
  readonly onAsked: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { isBusy, problem, makeBackup } = useBackupMaking((cause) => problemText(t, cause));
  return (
    <ModalDialog
      label={t("update.backups.move")}
      heading={t("update.backups.move")}
      isWide
      onClose={props.onClose}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {t("dialog.cancel")}
          </button>
          <button
            type="button"
            disabled={isBusy}
            {...arrivalMark}
            onClick={() => {
              makeBackup(true, props.onAsked);
            }}
          >
            {t("update.backups.create")}
          </button>
        </>
      }
    >
      <p>{t("update.backups.moveWhat")}</p>
      <p>{t("update.backups.keysWarning")}</p>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </ModalDialog>
  );
}
