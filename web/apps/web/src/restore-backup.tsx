// SPDX-License-Identifier: MPL-2.0

import "./restore-words.ts";

import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { FilePicker } from "./file-picker.tsx";
import { Loaded } from "./loaded.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import type { RestorePlaces } from "./restore-calls.ts";
import {
  backupWants,
  restoreHost,
  useRestoreFields,
  useRestoreFlow,
  useRestoreWait,
  type RestoreFlow,
  type RestoreStep,
} from "./restore-flow.ts";
import { RestoreQuestion } from "./restore-question.tsx";
import { useUpdate } from "./update-hooks.ts";
import { Button } from "./button.tsx";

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
 * backup… is pressed. Given setupCode, a new server's, from its first page: the same steps by the
 * setup's calls, with no own password to ask (§9.4).
 */
export function RestoreBackup(props: {
  readonly onClose: () => void;
  readonly setupCode?: string;
}): JSX.Element {
  const flow = useRestoreFlow(props.setupCode);
  return (
    <Loaded
      resource={flow.places}
      render={(places) => <RestoreSteps flow={flow} places={places} onClose={props.onClose} />}
    />
  );
}

function RestoreSteps(props: {
  readonly flow: RestoreFlow;
  readonly places: RestorePlaces;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { flow, places } = props;
  // The install's route, an admin's to read: a new server, which has no admin, says the general words.
  const update = useUpdate(flow.isOwnPasswordAsked);
  const { step } = flow;
  if (step.kind === "waiting") {
    return (
      <RestoreWait
        restoreId={step.restoreId}
        isRestartedBySelf={step.isRestartedBySelf}
        addressToOpen={step.addressToOpen}
      />
    );
  }
  const host = restoreHost(t("restore.server"), flow.listFolder);
  const backups = places.places.find((place) => place.place === "backups") ?? places.places[0];
  const route = update.state === "loaded" ? update.value?.installRoute : undefined;
  return (
    <>
      <FilePicker
        label={t("restore.picker")}
        hosts={[host]}
        startAt={
          backups === undefined ? undefined : { hostName: host.name, path: backups.directory }
        }
        wants={backupWants(t("restore.use"), places.backupEndings)}
        note={t(fromElsewhereKey(route))}
        isBusy={step.kind === "choosing" && step.isReading}
        busyUseLabel={t("restore.reading")}
        onCancelBusy={flow.cancelReading}
        refusal={step.kind === "choosing" ? step.refusal : undefined}
        onUse={(chosen) => {
          flow.read(chosen);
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
  const fields = useRestoreFields(step.check, flow);
  return (
    <RestoreQuestion
      check={step.check}
      isSending={step.isSending}
      refused={step.refused}
      adminName={flow.isOwnPasswordAsked ? flow.adminName : undefined}
      fields={fields}
      onClose={flow.closeQuestion}
    />
  );
}

/** The wait's words after ten minutes: to look at the server, naming any address to open (§9.3). */
function longText(t: TFunction, addressToOpen: string): string {
  return addressToOpen === ""
    ? t("restore.wait.long")
    : t("restore.wait.longAt", { address: addressToOpen });
}

/**
 * The wait after Restore (file-picker.md §9.3): the server restarting, or, where nothing restarts it,
 * that it must be started by hand; then which server came back. Never "Lost the connection"; after
 * ten minutes, to look at the server, and, where the page may not come back by itself, the address to
 * open. It closes only into the server that came back.
 */
export function RestoreWait(props: {
  readonly restoreId: string;
  readonly isRestartedBySelf: boolean;
  /** Where the page may not come back by itself, the address to open; else empty. */
  readonly addressToOpen: string;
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
          <Button variant="main" onClick={waited.goOn}>
            {t("restore.wait.signIn")}
          </Button>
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
        {waited.isLong && outcome !== "waitingForAStart" ? (
          <p>{longText(t, props.addressToOpen)}</p>
        ) : null}
      </output>
    </ModalDialog>
  );
}
