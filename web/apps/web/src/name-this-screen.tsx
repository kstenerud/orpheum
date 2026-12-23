// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useId, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { TextField } from "./field.tsx";
import { submitWith } from "./form-row.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { useScreenNaming, type ScreenNaming } from "./screen-naming.ts";
import { StatusNote } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";

/**
 * Name this screen of the screen deviceId, while screen-naming.ts says it is to be asked; nothing
 * otherwise. Shown by name-this-screen-code.tsx, in a chunk of its own, once the screen takes a cast.
 */
export function NameThisScreenOf(props: { readonly deviceId: number }): JSX.Element | null {
  const naming = useScreenNaming(props.deviceId);
  return naming === undefined ? null : <NameThisScreenDialog naming={naming} />;
}

/**
 * Name this screen (D773 §4, R22): its field filled with the name the screen has, Skip, then Save.
 * Skip keeps that name; Escape, Back and a press outside skip too.
 */
function NameThisScreenDialog(props: { readonly naming: ScreenNaming }): JSX.Element {
  const { t } = useTranslation();
  const { naming } = props;
  const formId = useId();
  const [name, setName] = useState(naming.device.name);
  return (
    <ModalDialog
      label={t("cast.nameThisScreen.heading")}
      heading={t("cast.nameThisScreen.heading")}
      onClose={naming.skip}
      footer={
        <>
          <button type="button" onClick={naming.skip}>
            {t("cast.nameThisScreen.skip")}
          </button>
          <SubmitButton
            label={t("cast.nameThisScreen.save")}
            isBusy={naming.isBusy}
            form={formId}
          />
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={submitWith(() => {
          naming.save(name);
        })}
      >
        <p>{t("cast.nameThisScreen.explain")}</p>
        <TextField
          label={t("cast.nameThisScreen.name")}
          maxLength={100}
          value={name}
          onChange={setName}
        />
        {naming.problem === undefined ? null : (
          <StatusNote told={{ kind: "problem", text: naming.problem }} />
        )}
      </form>
    </ModalDialog>
  );
}
