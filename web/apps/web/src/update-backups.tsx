// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";
import "./system.css";

import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { usePageAttention } from "./attention-list-hooks.ts";
import {
  useBackupMaking,
  useBackupsRead,
  useKeysPasswordChoosing,
  type Backups,
} from "./backups.ts";
import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { FormRow } from "./form-row.tsx";
import { i18n } from "./i18n.ts";
import { byteSizeText } from "./number-text.ts";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { PasswordField } from "./password-field.tsx";
import { preloadRestore, RestoreBackup } from "./restore-code.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { Section } from "./section.tsx";
import { SettingRowsView } from "./server-settings.tsx";
import { useServerSettings, useSettingChanges } from "./server-config.ts";
import type { Setting } from "./setting-values.ts";
import { StatusNote } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";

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
  /** Whether a backup was asked for, which Activity then shows. */
  readonly isAsked: boolean;
}

/**
 * Backups, on Updates and backups (D242 §5, K47): the newest the server made, Back up now, which asks
 * for one at once without the keys (D835 §4), the settings of how often and how many, where they
 * are, with the keys' password where they are also copied (D861 §4), and Move to another machine,
 * the backup with the server's keys behind its warning. Focus arrives on Back up now where the
 * address names the part (K11).
 */
export function UpdateBackups(props: { readonly isArrival: boolean }): JSX.Element {
  const { t } = useTranslation();
  const [backups, reload] = useBackupsRead();
  const isOld = usePageAttention("update").some((item) => item.kind === "backupOld");
  const [isAsked, setIsAsked] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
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
            onRestore={() => {
              setIsRestoring(true);
            }}
            settings={<BackupSettings />}
            keysPassword={<KeysPassword isSet={value.isKeysPasswordSet} onChosen={reload} />}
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
      {isRestoring ? (
        <LaterScreen resetKey="restore">
          <RestoreBackup
            onClose={() => {
              setIsRestoring(false);
            }}
          />
        </LaterScreen>
      ) : null}
    </>
  );
}

/** Loads the restore's code as its button is pointed at or focused. */
function preloadRestoreAhead(): void {
  void preloadRestore();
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
  /** Restore a backup… (file-picker.md §9.1). */
  readonly onRestore: () => void;
  /** The backup settings' rows. */
  readonly settings: ReactNode;
  /** The form choosing the keys' password, shown where the backups are also copied (D861 §4). */
  readonly keysPassword: ReactNode;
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
      <BackupsKept backups={backups} keysPassword={props.keysPassword} />
      <p>
        <button type="button" onClick={props.onMove}>
          {t("update.backups.move")}
        </button>
      </p>
      <p>{t("update.backups.moveWhat")}</p>
      <p>
        <button
          type="button"
          onPointerEnter={preloadRestoreAhead}
          onFocus={preloadRestoreAhead}
          onClick={props.onRestore}
        >
          {t("update.backups.restore")}
        </button>
      </p>
      <p>{t("update.backups.restoreWhat")}</p>
    </Section>
  );
}

/**
 * Why the last copy to the copies folder failed (D595 §8), while it did and there is that folder: a
 * failure from before, said first. The admin's own page says the reason, which Overview does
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
 * Where the backups are, and, when each is also copied to a folder outside the server (Windows,
 * D595 §8), that folder, whether the keys are copied beside them, which they are not until an admin
 * chooses their password, and the form choosing it (D861 §4); then the backups kept, newest first,
 * folded under their count.
 */
function BackupsKept(props: {
  readonly backups: Backups;
  readonly keysPassword: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const listed = props.backups.backups ?? [];
  const copiesDirectory = props.backups.copiesDirectory ?? "";
  return (
    <>
      <p>{t("update.backups.where", { directory: props.backups.directory })}</p>
      {copiesDirectory === "" ? null : (
        <>
          <p>{t("update.backups.copies", { folder: copiesDirectory })}</p>
          {props.backups.isKeysPasswordSet ? (
            <p>{t("update.backups.keysCopied")}</p>
          ) : (
            <p className="needs-fixing">{t("update.backups.keysNotCopied")}</p>
          )}
          {props.keysPassword}
        </>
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

/**
 * The keys' password (D861 §4): the server seals its keys with it in a file beside the backup copies,
 * keeps a key made from it and never the password, and a restore asks for it. Choosing it again
 * writes the file again, which only the new one opens.
 */
function KeysPassword(props: {
  readonly isSet: boolean;
  readonly onChosen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [isChosen, setIsChosen] = useState(false);
  const { isBusy, problem, choosePassword } = useKeysPasswordChoosing((cause) =>
    problemText(t, cause),
  );
  return (
    <FormRow
      onSubmit={() => {
        setIsChosen(false);
        choosePassword(password, () => {
          setPassword("");
          setIsChosen(true);
          props.onChosen();
        });
      }}
    >
      <PasswordField
        label={t("update.backups.keysPassword")}
        hint={t("update.backups.keysPasswordHint")}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
      />
      <SubmitButton
        label={props.isSet ? t("update.backups.keysChange") : t("update.backups.keysChoose")}
        isBusy={isBusy}
      />
      {isChosen ? <output>{t("update.backups.keysChosen")}</output> : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </FormRow>
  );
}
