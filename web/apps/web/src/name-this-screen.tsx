// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useId, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import { TextField } from "./field.tsx";
import { submitWith } from "./form-row.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { useMyDeviceChanges } from "./my-devices.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";
import { useRequest } from "./use-request.ts";

/**
 * Rename this screen (D773 §4, D817 §1), opened from the cast's remote's ⚙ (cast-remote-rename.tsx):
 * its field filled with the name the screen has, Cancel, then Save. Save renames the device as Your
 * devices does (D752 §6), so the name reaches every open list at once, and closes; a rename refused
 * says why and stays open. Cancel, Escape, Back and a press outside keep the name as it is.
 */
export function NameThisScreenDialog(props: {
  readonly device: Device;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { device, onClose } = props;
  const formId = useId();
  const [name, setName] = useState(device.name);
  const changes = useMyDeviceChanges();
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const save = (): void => {
    const kept = name.trim();
    runRequest(async () => {
      await changes.rename(device.id, kept === "" ? device.name : kept);
      onClose();
    });
  };
  return (
    <ModalDialog
      label={t("cast.nameThisScreen.heading")}
      heading={t("cast.nameThisScreen.heading")}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose}>
            {t("cast.nameThisScreen.cancel")}
          </button>
          <SubmitButton label={t("cast.nameThisScreen.save")} isBusy={isBusy} form={formId} />
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submitWith(save)}>
        <p>{t("cast.nameThisScreen.explain")}</p>
        <TextField
          label={t("cast.nameThisScreen.name")}
          maxLength={100}
          value={name}
          onChange={setName}
        />
        {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
      </form>
    </ModalDialog>
  );
}
