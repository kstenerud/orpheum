// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's evidence on the folder open (file-picker.md §3.1, §5), drawn: a panel at the right
 * of the list where the picker is wide, a line over its buttons where it is not.
 */

import "./file-picker-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Evidence, EvidenceOf, EvidenceShown } from "./file-picker-evidence.ts";
import type { PickerMoves } from "./file-picker-model.ts";

/**
 * The page's evidence on the folder open: checking while it is asked, then its words, and a folder
 * near it that fits better, which a press opens; nothing where it has none. The live region says it,
 * so this is not one.
 */
export function PickerEvidence(props: {
  readonly evidence: EvidenceShown;
  readonly moves: PickerMoves;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { evidence } = props;
  if (evidence.kind === "none") {
    return null;
  }
  return (
    <section className="file-picker__evidence" aria-label={t("filePicker.evidence")}>
      {evidence.kind === "checking" ? <p>{t("filePicker.checking")}</p> : null}
      {evidence.kind === "told" && evidence.evidence.words !== "" ? (
        <p>{evidence.evidence.words}</p>
      ) : null}
      {evidence.kind === "told" && evidence.evidence.nearer !== undefined ? (
        <NearerFolder nearer={evidence.evidence.nearer} moves={props.moves} />
      ) : null}
    </section>
  );
}

/** A folder near the one open that fits better: said, and opened when pressed (file-picker.md §5). */
function NearerFolder(props: {
  readonly nearer: NonNullable<Evidence["nearer"]>;
  readonly moves: PickerMoves;
}): JSX.Element {
  const { nearer, moves } = props;
  return (
    <button
      type="button"
      className="file-picker__nearer"
      onClick={() => {
        moves.go(nearer.place);
      }}
    >
      {nearer.words}
    </button>
  );
}

/** The picker's dialog size: large, or with a page's evidence large with a panel (file-picker.md §3). */
export function pickerSizeOf(
  evidenceOf: EvidenceOf | undefined,
): { readonly isLarge: true } | { readonly isLargeWithPanel: true } {
  return evidenceOf === undefined ? { isLarge: true } : { isLargeWithPanel: true };
}

/** The picker's grid: with a page's evidence it has a place for it (file-picker.css). */
export function pickerGridClassOf(evidenceOf: EvidenceOf | undefined): string {
  return evidenceOf === undefined
    ? "file-picker__grid"
    : "file-picker__grid file-picker__grid--evidence";
}
