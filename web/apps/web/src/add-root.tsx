// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./file-picker-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { FilePickerOpener } from "./file-picker-opener.tsx";
import type { PickerHost } from "./file-picker-state.ts";
import type { Settled } from "./library-actions.ts";
import type { Place } from "./node-folders.ts";

/**
 * Adding a folder to a library (D359 §3): one of the connected machines' folders, or a folder inside
 * one, chosen in the file picker (file-picker.md §3), which the server adds and scans. The picker
 * waits while the add is asked, through its preview (D671 §6): it closes once the folder is added or
 * its warning is held for the admin's answer, and says a refusal over its buttons, staying open to
 * choose again. Nothing is offered while no machine is there.
 */
export function AddRoot(props: {
  readonly hosts: readonly PickerHost[];
  readonly onAdd: (place: Place, settled: Settled) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [isBusy, setIsBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  if (props.hosts.length === 0) {
    return null;
  }
  return (
    <FilePickerOpener
      opener={t("libraries.addRoot")}
      label={t("libraries.addRootHeading")}
      hosts={props.hosts}
      wants="folder"
      useLabel={(folder) => t("filePicker.use", { folder })}
      isBusy={isBusy}
      refusal={refusal}
      onUse={(place, close) => {
        setIsBusy(true);
        setRefusal(undefined);
        props.onAdd({ nodeName: place.hostName, path: place.path }, (outcome) => {
          setIsBusy(false);
          if (outcome.isRefused) {
            setRefusal(outcome.refusal);
          } else {
            close();
          }
        });
      }}
      onClosed={() => {
        setRefusal(undefined);
      }}
    />
  );
}
