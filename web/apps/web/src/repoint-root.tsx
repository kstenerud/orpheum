// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./file-picker-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { FilePickerOpener } from "./file-picker-opener.tsx";
import { placeText } from "./file-picker-path.ts";
import type { PickerHost } from "./file-picker-state.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { isSamePlace, useRepointCheck, type RepointReport } from "./repoint-preview.ts";
import { StatusNote } from "./status-note.tsx";
import type { Place } from "./node-folders.ts";

/**
 * The words for each reason the dry run gives that a repoint is refused (repoint-library.md, "The
 * spec"); a reason this client does not know gets general words.
 */
const refusalKeys: ReadonlyMap<string, string> = new Map([
  ["nothingToMove", "libraries.repointRefusedNothingToMove"],
  ["sameFolder", "libraries.repointRefusedSameFolder"],
  ["targetNotReadable", "libraries.repointRefusedTargetNotReadable"],
  ["targetHoldsKnown", "libraries.repointRefusedTargetHoldsKnown"],
  ["libraryWouldNest", "libraries.repointRefusedLibraryWouldNest"],
  ["scanInProgress", "libraries.repointRefusedScanInProgress"],
]);

/**
 * Saying a folder moved (D429 §2), its "This folder moved…" under its "…" (ui-audit-2026-11-04.md §3,
 * A library): a dialog where the admin chooses where it is now in the file picker (file-picker.md §3),
 * which opens at the folder's own place, or the nearest folder above it that is there, then checks what
 * the move would do, a dry run that changes nothing. The folder's own place is not offered. "Keep it
 * where it is", the least harmful choice, comes before the check and is focused as it opens (D421):
 * marked the arrival by hand. It starts at the first other place offered. A check that refuses the
 * move says why in the dialog; one that refuses nothing makes the dialog the confirm (ConfirmDialog,
 * ui.md rule 8), in its place and not over it: the dry run's report its body, Keep it where it is its
 * abort and Use the new place its red action (D822 §6), which alone moves everything known under the
 * folder to the new path with its history; the next scan confirms each file.
 */
export function RepointDialog(props: {
  readonly from: Place;
  readonly places: readonly Place[];
  /** The media machines, which the file picker walks to choose where the folder is now. */
  readonly hosts: readonly PickerHost[];
  readonly onRepoint: (to: Place) => void;
  readonly onClose: () => void;
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const written = (place: Place): string =>
    placeText(place.nodeName, place.path, place.nodeName === props.onlyMachineName);
  const [chosen, setChosen] = useState<Place | undefined>(() =>
    props.places.find((place) => !isSamePlace(place, props.from)),
  );
  const { report, check, forget } = useRepointCheck(props.from, chosen);
  const checked = report?.report;
  if (chosen !== undefined && checked !== undefined && (checked.refusals ?? []).length === 0) {
    return (
      <ConfirmDialog
        question={t("libraries.repointQuestion", {
          place: written(chosen),
        })}
        consequence={t("libraries.repointConsequence")}
        confirmLabel={t("libraries.repointConfirm")}
        cancelLabel={t("libraries.repointKeep")}
        onConfirm={() => {
          props.onRepoint(chosen);
        }}
        onClose={props.onClose}
      >
        <RepointReportView report={checked} />
      </ConfirmDialog>
    );
  }
  const heading = t("libraries.repointHeading");
  return (
    // Its check, preview and apply become a page, "A library folder moved", in the pages batch
    // (dialogs-spec, ui.md rule 6); until then it keeps today's behaviour.
    <ModalDialog label={heading} heading={heading} onClose={props.onClose}>
      <RepointChoice
        chosen={chosen === undefined ? undefined : written(chosen)}
        onCheck={check}
        onKeep={props.onClose}
      />{" "}
      <RepointPicker
        from={props.from}
        hosts={props.hosts}
        onChoose={(place) => {
          setChosen(place);
          forget();
        }}
      />
      {report?.failure === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: report.failure }} />
      )}
      {checked === undefined ? null : <RepointReportView report={checked} />}
    </ModalDialog>
  );
}

/**
 * Choosing where the folder is now in the file picker, opened at its own place: a place other than
 * its own is chosen, and the picker closes either way.
 */
function RepointPicker(props: {
  readonly from: Place;
  readonly hosts: readonly PickerHost[];
  readonly onChoose: (place: Place) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { from } = props;
  return (
    <FilePickerOpener
      opener={t("libraries.browseInside")}
      label={t("libraries.repointHeading")}
      hosts={props.hosts}
      wants="folder"
      startAt={{ hostName: from.nodeName, path: from.path }}
      useLabel={(folder) => t("filePicker.use", { folder })}
      onUse={(picked, close) => {
        const place = { nodeName: picked.hostName, path: picked.path };
        if (!isSamePlace(place, from)) {
          props.onChoose(place);
        }
        close();
      }}
    />
  );
}

/**
 * Where the folder is now, the first other place offered until another is chosen in the picker, and
 * keeping it where it is or checking the move.
 */
function RepointChoice(props: {
  /** The place chosen, written (placeText). */
  readonly chosen: string | undefined;
  readonly onCheck: () => void;
  readonly onKeep: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <span>
      {t("libraries.repointTo")}{" "}
      <output className="repoint-root__chosen">{props.chosen ?? null}</output>{" "}
      {t("libraries.repointConsequence")}{" "}
      <button type="button" {...arrivalMark} onClick={props.onKeep}>
        {t("libraries.repointKeep")}
      </button>{" "}
      <button type="button" onClick={props.onCheck}>
        {t("libraries.repointCheck")}
      </button>
    </span>
  );
}

/**
 * What the move would do, from its dry run: how many places move, a few of them, the library folders
 * that go with it (a folder removed from its library moves too, as removed, and says so), what each
 * library gains and loses, and each reason it is refused, with what is in
 * the way at the new folder.
 */
function RepointReportView(props: { readonly report: RepointReport }): JSX.Element {
  const { t } = useTranslation();
  const { report } = props;
  return (
    <output>
      <p>
        {t("libraries.repointMoves", {
          live: report.livePlaceCount,
          removed: report.removedPlaceCount,
        })}
      </p>
      <ul>
        {(report.examples ?? []).map((example) => (
          <li key={example.path}>
            {t("libraries.repointExample", { path: example.path, newPath: example.newPath })}
          </li>
        ))}
        {(report.roots ?? []).map((root) => (
          <li key={`${String(root.libraryId)}:${root.path}`}>
            {t(root.isLive ? "libraries.repointRootMoves" : "libraries.repointRetiredRootMoves", {
              library: root.libraryName,
              path: root.path,
              newPath: root.newPath,
            })}
          </li>
        ))}
        {(report.libraries ?? []).map((change) => (
          <li key={change.libraryId}>
            {t("libraries.repointLibraryChange", {
              library: change.libraryName,
              gains: change.gainsCount,
              loses: change.losesCount,
            })}
          </li>
        ))}
      </ul>
      {report.isCrossNode ? <p>{t("libraries.repointCrossNode")}</p> : null}
      {report.lookAlikeCount === 0 ? null : (
        <p>{t("libraries.repointLookAlikes", { count: report.lookAlikeCount })}</p>
      )}
      <RepointRefusals report={report} />
    </output>
  );
}

/** Each reason the move is refused, and what is already known at the new folder. */
function RepointRefusals(props: { readonly report: RepointReport }): JSX.Element | null {
  const { t } = useTranslation();
  const { report } = props;
  const refusals = report.refusals ?? [];
  if (refusals.length === 0) {
    return null;
  }
  return (
    <>
      {refusals.map((refusal) => (
        <StatusNote
          key={refusal}
          told={{
            kind: "problem",
            text: `${t("libraries.repointRefused")} ${t(refusalKeys.get(refusal) ?? "libraries.repointRefusedOther")}`,
          }}
        />
      ))}
      {report.conflictCount === 0 ? null : (
        <>
          <p>{t("libraries.repointConflicts", { count: report.conflictCount })}</p>
          <ul>
            {(report.conflictExamples ?? []).map((path) => (
              <li key={path}>
                <code>{path}</code>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
