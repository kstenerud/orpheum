// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./file-picker-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { FilePicker } from "./file-picker-code.tsx";
import { placeText } from "./file-picker-path.ts";
import type { PickerHost } from "./file-picker-state.ts";
import type { Place } from "./node-folders.ts";
import {
  isAbove,
  isSameFolder,
  likenessSentence,
  useRepointDryRun,
  useRepointEvidence,
  type RepointAsked,
  type RepointReport,
} from "./repoint-evidence.ts";
import { LaterScreen } from "./screen-load.tsx";

/**
 * Saying a folder moved (D429 §2), its "This folder moved…" under its "…" (ui-audit-2026-11-04.md §3,
 * A library), all in the file picker's place (file-picker.md §5): the picker opens at once, at the
 * folder's own place or the nearest folder above it that is there, and shows on each folder opened
 * how much it holds of what the folder held and what choosing it would do, never refusing it on sight
 * (repoint-evidence.ts, D887). Use on the folder itself closes the picker, nothing changed (D887 §5);
 * elsewhere it asks the dry run, which changes nothing: a refusal, or a dry run that
 * fails, is said in the picker's requestor and the picker stays (D884 §1); otherwise the one question
 * stacks over the picker (D885 §1): ConfirmDialog (ui.md rule 8), the dry run's report and how many
 * of the names are there its body, Use the new place its red action (D822 §6), which alone moves
 * everything known under the folder to the new path with its history; the next scan confirms each
 * file. Its Cancel goes back to the picker.
 */
export function RepointDialog(props: {
  readonly from: Place;
  /** The name of the library whose folder moved, which the picker's words call it by. */
  readonly libraryName?: string | undefined;
  /** The media machines, which the file picker walks to choose where the folder is now. */
  readonly hosts: readonly PickerHost[];
  readonly onRepoint: (to: Place) => void;
  readonly onClose: () => void;
  /** The one machine there is, whose folders are written as their paths alone (placeText). */
  readonly onlyMachineName?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { from } = props;
  const evidenceOf = useRepointEvidence(from, props.libraryName);
  const { isBusy, refusal, asked, askDryRun, forget } = useRepointDryRun(from);
  return (
    <>
      <LaterScreen resetKey="file-picker">
        <FilePicker
          label={t("libraries.repointHeading")}
          hosts={props.hosts}
          wants="folder"
          startAt={{ hostName: from.nodeName, path: from.path }}
          evidenceOf={evidenceOf}
          isBusy={isBusy}
          refusal={refusal}
          onUse={(picked) => {
            if (isSameFolder(from, { nodeName: picked.hostName, path: picked.path })) {
              props.onClose();
            } else {
              askDryRun(picked);
            }
          }}
          onClose={props.onClose}
        />
      </LaterScreen>
      {asked === undefined ? null : (
        <RepointConfirm
          asked={asked}
          isWidening={isAbove(from, asked.to)}
          written={placeText(
            asked.to.nodeName,
            asked.to.path,
            asked.to.nodeName === props.onlyMachineName,
          )}
          onConfirm={() => {
            props.onRepoint(asked.to);
            props.onClose();
          }}
          onCancel={forget}
        />
      )}
    </>
  );
}

/**
 * The move's one question (D822 §6), over the picker: the dry run's report and how many of the names
 * known are at the new folder its body, Cancel back to the picker, Use the new place red. A folder
 * above the one that moved becomes the library's folder, its files staying where they are, and the
 * question says so (D887 §5).
 */
function RepointConfirm(props: {
  readonly asked: RepointAsked;
  /** The folder chosen is above the one that moved, which it replaces as the library's folder. */
  readonly isWidening: boolean;
  /** The folder chosen, written (placeText). */
  readonly written: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { report } = props.asked;
  const likeness = likenessSentence(t, report);
  return (
    <ConfirmDialog
      question={t(
        props.isWidening ? "libraries.repointWidenQuestion" : "libraries.repointQuestion",
        {
          place: props.written,
        },
      )}
      consequence={t(
        props.isWidening ? "libraries.repointWidenConsequence" : "libraries.repointConsequence",
      )}
      confirmLabel={t("libraries.repointConfirm")}
      onConfirm={props.onConfirm}
      onClose={props.onCancel}
    >
      {likeness === undefined || props.isWidening ? null : <p>{likeness}</p>}
      <RepointReportView report={report} isWidening={props.isWidening} />
    </ConfirmDialog>
  );
}

/**
 * What the move would do, from its dry run: how many places move, a few of them, the library folders
 * that go with it (a folder removed from its library moves too, as removed, and says so) and what each
 * library gains and loses. A folder widened moves no place, and says none.
 */
function RepointReportView(props: {
  readonly report: RepointReport;
  readonly isWidening: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { report } = props;
  return (
    <output>
      {props.isWidening ? null : (
        <p>
          {t("libraries.repointMoves", {
            live: report.livePlaceCount,
            removed: report.removedPlaceCount,
          })}
        </p>
      )}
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
    </output>
  );
}
