// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's evidence on the folder open (file-picker.md §3.1, §5), drawn: a panel at the right
 * of the list where the picker is wide, a line over its buttons where it is not.
 */

import "./file-picker-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { EvidenceOf, EvidenceShown } from "./file-picker-evidence.ts";
import { AboutIcon } from "./icons.tsx";

/**
 * The page's evidence on the folder open: checking while it is asked, then its words, and its notes of
 * what choosing the folder would do, each a line beside an information icon (D887 §4); nothing where
 * it has none. The live region says it, so this is not one.
 */
export function PickerEvidence(props: { readonly evidence: EvidenceShown }): JSX.Element | null {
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
      {evidence.kind === "told"
        ? (evidence.evidence.notes ?? []).map((note) => (
            <p key={note} className="file-picker__note">
              <AboutIcon />
              <span>{note}</span>
            </p>
          ))
        : null}
    </section>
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
