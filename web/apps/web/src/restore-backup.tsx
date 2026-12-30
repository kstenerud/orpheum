// SPDX-License-Identifier: MPL-2.0

import "./restore-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { FilePicker } from "./file-picker.tsx";
import { Loaded } from "./loaded.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import {
  backupWants,
  restoreHost,
  useRestoreFields,
  useRestoreFlow,
  useRestoreWait,
  type RestoreFlow,
  type RestorePlace,
  type RestoreStep,
} from "./restore-flow.ts";
import { RestoreQuestion } from "./restore-question.tsx";
import { useUpdate } from "./update.tsx";

/** Where the install keeps the backups folder, said by its route (file-picker.md §9.1). */
function fromElsewhereKey(route: string | undefined): string {
  if (route === "synology") {
    return "restore.fromElsewhereSynology";
  }
  return route === "windows" ? "restore.fromElsewhereWindows" : "restore.fromElsewhere";
}

/**
 * Restore a backup (file-picker.md §9.1): the file picker in the backups folder, the copies folder
 * beside it where there is one; Use this backup reads the file, Cancel stopping it; then the one
 * question; then the wait for the server. Loaded with its own code (restore-code.tsx) as Restore a
 * backup… is pressed.
 */
export function RestoreBackup(props: { readonly onClose: () => void }): JSX.Element {
  const flow = useRestoreFlow();
  return (
    <Loaded
      resource={flow.places}
      render={(places) => <RestoreSteps flow={flow} places={places} onClose={props.onClose} />}
    />
  );
}

function RestoreSteps(props: {
  readonly flow: RestoreFlow;
  readonly places: readonly RestorePlace[];
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const update = useUpdate(true);
  const { flow, places } = props;
  const { step } = flow;
  if (step.kind === "waiting") {
    return <RestoreWait restoreId={step.restoreId} isRestartedBySelf={step.isRestartedBySelf} />;
  }
  const host = restoreHost(t("restore.server"), places, flow.readPlaces);
  const backups = places.find((place) => place.place === "backups") ?? places[0];
  const route = update.state === "loaded" ? update.value?.installRoute : undefined;
  return (
    <>
      <FilePicker
        label={t("restore.picker")}
        hosts={[host]}
        startAt={
          backups === undefined ? undefined : { hostName: host.name, path: backups.directory }
        }
        wants={backupWants(t("restore.use"))}
        note={t(fromElsewhereKey(route))}
        isBusy={step.kind === "choosing" && step.isReading}
        busyUseLabel={t("restore.reading")}
        onCancelBusy={flow.cancelReading}
        refusal={step.kind === "choosing" ? step.refusal : undefined}
        onUse={(chosen) => {
          flow.read(chosen, places);
        }}
        onClose={props.onClose}
      />
      {step.kind === "asking" ? (
        <RestoreAsking step={step} flow={flow} key={step.check.checkId} />
      ) : null}
    </>
  );
}

/** The question about the backup checked, with its fields. */
function RestoreAsking(props: {
  readonly step: Extract<RestoreStep, { kind: "asking" }>;
  readonly flow: RestoreFlow;
}): JSX.Element {
  const { step, flow } = props;
  const fields = useRestoreFields(step.check, flow.send);
  return (
    <RestoreQuestion
      backup={step.backup}
      check={step.check}
      isSending={step.isSending}
      refused={step.refused}
      adminName={flow.adminName}
      fields={fields}
      onClose={flow.closeQuestion}
    />
  );
}

/**
 * The wait after Restore (file-picker.md §9.3): the server restarting, or, where nothing restarts it,
 * that it must be started by hand; then which server came back. Never "Lost the connection"; after
 * ten minutes, to look at the server. It closes only into the server that came back.
 */
export function RestoreWait(props: {
  readonly restoreId: string;
  readonly isRestartedBySelf: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const waited = useRestoreWait(props.restoreId);
  const { outcome } = waited;
  const isOver = outcome === "restored" || outcome === "notRestored";
  return (
    <ModalDialog
      label={t("restore.wait.heading")}
      heading={t("restore.wait.heading")}
      onClose={() => undefined}
      footer={
        isOver ? (
          <button type="button" className="main" onClick={waited.goOn}>
            {t("restore.wait.signIn")}
          </button>
        ) : null
      }
    >
      <output aria-live="polite">
        {outcome === "restored" ? <p>{t("restore.wait.restored")}</p> : null}
        {outcome === "notRestored" ? <p>{t("restore.wait.notRestored")}</p> : null}
        {outcome === "waitingForAStart" ? <p>{t("restore.wait.waitingForAStart")}</p> : null}
        {outcome === undefined ? (
          <p>
            {props.isRestartedBySelf ? t("restore.wait.restarting") : t("restore.happensByHand")}
          </p>
        ) : null}
        {waited.isLong && outcome !== "waitingForAStart" ? <p>{t("restore.wait.long")}</p> : null}
      </output>
    </ModalDialog>
  );
}
