// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";
import "./match-correction.css";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CandidateChooser } from "./candidate-chooser.tsx";
import { identifyProblemText } from "./candidate-chooser-model.ts";
import { FilingReportButton } from "./filing-report.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import type { MoreAction } from "./more-actions-model.ts";
import { useMatchConfirming } from "./match-confirm.ts";

/**
 * An admin's "Identified incorrectly" on a film's, an episode's or a series' page, one entry of its
 * "…" menu for what all stems from a file wrongly identified (the owner, 2026-10-29: "keep only
 * 'Identified incorrectly', which opens a modal ... offering Rescan, Enter manually, and Report
 * this"); its Rescan has since moved to the menu itself (D535 §5). isWork says the item is a film or
 * a series, which alone a chosen match applies to (D301 §2); an episode's or another video's offers
 * only its report (D306 §3). The page
 * gives it to an admin alone.
 */
export function identifiedIncorrectlyAction(
  t: ReturnType<typeof useTranslation>["t"],
  item: {
    readonly itemId: number;
    readonly isWork: boolean;
    readonly onCorrected: () => void;
    /** Its files' names and their folders', which may hold clues the scanner missed (fileNamesOf). */
    readonly files?: readonly FileNames[];
  },
): MoreAction {
  return {
    key: "identified-incorrectly",
    label: t("title.identifiedIncorrectly"),
    dialog: (close) => <IdentifiedIncorrectlyDialog {...item} onClose={close} />,
  };
}

/** A file's own name and the name of the folder it is in, never the path to them. */
export interface FileNames {
  readonly name: string;
  readonly folder: string | undefined;
}

/**
 * The names of the files a title's versions hold, each its own name and its parent folder's, which
 * may hold clues the scanner missed (the owner, 2026-10-20). The API sends a file's path to an admin
 * at home alone (item.go's versionBodies), so a file without one is left out; only the last two
 * parts of a path are kept, so the library's layout is not shown.
 */
export function fileNamesOf(
  versions: readonly {
    readonly files: readonly { readonly path?: string | undefined }[] | null;
  }[],
): FileNames[] {
  return versions.flatMap((version) =>
    (version.files ?? []).flatMap((file) => {
      const parts = (file.path ?? "").split(/[/\\]/u).filter((part) => part !== "");
      const name = parts.at(-1);
      return name === undefined ? [] : [{ name, folder: parts.at(-2) }];
    }),
  );
}

/**
 * An admin's "Identified correctly" beside "Identified incorrectly" on a page whose match is a
 * guess (D301 §4, D307 §2): it confirms the match as it stands, a person's from then on, and the
 * page, told, reads it again without its guessed mark, and so without this entry (the owner,
 * 2026-10-30: "No way to mark a guessed film 'identified correctly'"). The page gives it to an admin
 * alone, on an item whose match is a guess alone.
 */
export function identifiedCorrectlyAction(
  t: ReturnType<typeof useTranslation>["t"],
  item: { readonly itemId: number; readonly onConfirmed: () => void },
): MoreAction {
  return {
    key: "identified-correctly",
    label: t("title.identifiedCorrectly"),
    dialog: (close) => <IdentifiedCorrectlyDialog {...item} onClose={close} />,
  };
}

/** The dialog "Identified correctly" opens: what confirming does, and Confirm. */
function IdentifiedCorrectlyDialog(props: {
  readonly itemId: number;
  readonly onConfirmed: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const confirming = useMatchConfirming(props.itemId, (cause) => identifyProblemText(t, cause));
  const heading = t("title.identifiedCorrectly");
  const confirmMatch = (
    <button
      type="button"
      {...arrivalMark}
      disabled={confirming.isBusy}
      onClick={() => {
        confirming.confirm(() => {
          props.onClose();
          props.onConfirmed();
        });
      }}
    >
      {t("title.confirmMatch")}
    </button>
  );
  return (
    <ModalDialog
      label={heading}
      heading={heading}
      onClose={props.onClose}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {t("dialog.cancel")}
          </button>
          {confirmMatch}
        </>
      }
    >
      <p>{t("title.identifiedCorrectlyExplain")}</p>
      {confirming.problem === undefined ? null : <output>{confirming.problem}</output>}
    </ModalDialog>
  );
}

/**
 * The dialog "Identified incorrectly" opens: Enter manually, which opens the works its search
 * found to choose one as its match, final as any person's choice (D301 §2), and Report this. A press
 * outside it closes it, as every dialog a menu opens does (the owner, 2026-10-29).
 */
function IdentifiedIncorrectlyDialog(props: {
  readonly itemId: number;
  readonly isWork: boolean;
  readonly onCorrected: () => void;
  readonly files?: readonly FileNames[] | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [isChoosing, setIsChoosing] = useState(false);
  const heading = t("title.identifiedIncorrectly");
  return (
    // Its search and its choice of a match become a page, "Fix the match", in the pages batch
    // (dialogs-spec, ui.md rule 6); until then it keeps today's behaviour.
    <ModalDialog label={heading} heading={heading} onClose={props.onClose}>
      {(props.files ?? []).map((file) => (
        <p key={`${file.folder ?? ""}/${file.name}`} className="identified-files">
          {t("title.identifiedFile", { name: file.name })}
          {file.folder === undefined ? null : (
            <>
              <br />
              {t("title.identifiedFolder", { name: file.folder })}
            </>
          )}
        </p>
      ))}
      <div className="more-actions__offers">
        {props.isWork ? (
          <button
            type="button"
            aria-expanded={isChoosing}
            onClick={() => {
              setIsChoosing(!isChoosing);
            }}
          >
            {t("identify.enterManually")}
          </button>
        ) : null}
        {isChoosing ? (
          <CandidateChooser
            itemId={props.itemId}
            onChosen={() => {
              props.onClose();
              props.onCorrected();
            }}
          />
        ) : null}
        <FilingReportButton itemId={props.itemId} />
      </div>
    </ModalDialog>
  );
}
