// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./file-picker-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAddedFolderEvidence } from "./add-root-evidence.ts";
import { FilePickerOpener } from "./file-picker-opener.tsx";
import type { PickerHost } from "./file-picker-state.ts";
import type { LibraryFolders } from "./folder-nesting.ts";
import type { Settled } from "./library-actions.ts";
import type { Place } from "./node-folders.ts";

/**
 * Adding a folder to a library (D359 §3): one of the connected machines' folders, or a folder inside
 * one, chosen in the file picker (file-picker.md §3), which the server adds and scans. The picker
 * waits while the add is asked, through its preview (D671 §6): it closes once the folder is added or
 * its warning is held for the admin's answer, and says a refusal over its buttons, staying open to
 * choose again. Each folder open says, from the libraries the page read, whether the add would be
 * refused, and which other library keeps the videos in a folder inside it (add-root-evidence.ts).
 * Nothing is offered while no machine is there.
 */
export function AddRoot(props: {
  readonly hosts: readonly PickerHost[];
  /** The library the folder is added to. */
  readonly libraryId: number;
  /** Every library, its own among them, whose folders the evidence weighs (D671). */
  readonly libraries: readonly LibraryFolders[];
  readonly onAdd: (place: Place, settled: Settled) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [isBusy, setIsBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const evidenceOf = useAddedFolderEvidence(props.libraryId, props.libraries);
  if (props.hosts.length === 0) {
    return null;
  }
  return (
    <FilePickerOpener
      opener={t("libraries.addRoot")}
      label={t("libraries.addRootHeading")}
      hosts={props.hosts}
      wants="folder"
      evidenceOf={evidenceOf}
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
