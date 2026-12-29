// SPDX-License-Identifier: MPL-2.0

/**
 * The evidence a page gives on the folder open in the file picker (file-picker.md §3, §5): whether it
 * is the right one, asked of the page a moment after the folder is open, and the confidence the main
 * button follows.
 */

import { useEffect, useState } from "react";

import type { PickerPlace } from "./file-picker-path.ts";
import { pickerChoice } from "./file-picker-rows.ts";
import type { PickerState } from "./file-picker-state.ts";

/**
 * How sure the page is that the folder is the one: good, the main button coral; unsure and doubtful,
 * plain; refused, no button; none, no evidence and a plain button (file-picker.md §3.1, §5).
 */
export type Confidence = "good" | "unsure" | "doubtful" | "refused" | "none";

/** A page's evidence on a folder, in its own words. */
export interface Evidence {
  readonly confidence: Confidence;
  /** What the panel says; with refused, why it can't be used. Empty with none. */
  readonly words: string;
  /** A folder near it that fits better, said, and gone to when pressed (file-picker.md §5). */
  readonly nearer?: { readonly place: PickerPlace; readonly words: string } | undefined;
}

/** What a page answers evidence with: the folder, and a signal that says the picker moved on. */
export type EvidenceOf = (place: PickerPlace, signal: AbortSignal) => Promise<Evidence>;

/** The evidence shown: none asked, asked and not yet answered, or the page's answer. */
export type EvidenceShown =
  | { readonly kind: "none" }
  | { readonly kind: "checking"; readonly place: PickerPlace }
  | { readonly kind: "told"; readonly place: PickerPlace; readonly evidence: Evidence };

/** How long a folder is open before its evidence is asked: a walk through it asks nothing (§5). */
export const evidenceWaitMilliseconds = 300;

/** The confidence the main button follows: checking while asked, none where none is asked. */
export function confidenceOf(shown: EvidenceShown): Confidence | "checking" {
  switch (shown.kind) {
    case "none":
      return "none";
    case "checking":
      return "checking";
    case "told":
      return shown.evidence.confidence;
  }
}

/**
 * The evidence on the folder open, where the page gives evidenceOf and a folder is wanted: asked
 * evidenceWaitMilliseconds after it is open and listed, the ask ended when the picker moves on; an
 * ask that fails shows none.
 */
export function useEvidence(
  evidenceOf: EvidenceOf | undefined,
  state: PickerState,
  isFolderWanted: boolean,
): EvidenceShown {
  const place =
    evidenceOf === undefined || !isFolderWanted ? undefined : pickerChoice(state, "folder");
  const key = place === undefined ? undefined : `${place.hostName}\u0000${place.path}`;
  const [told, setTold] = useState<
    { readonly key: string; readonly evidence: Evidence | undefined } | undefined
  >(undefined);
  useEffect(() => {
    if (key === undefined || place === undefined || evidenceOf === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      evidenceOf(place, controller.signal).then(
        (evidence) => {
          if (!controller.signal.aborted) {
            setTold({ key, evidence });
          }
        },
        () => {
          if (!controller.signal.aborted) {
            setTold({ key, evidence: undefined });
          }
        },
      );
    }, evidenceWaitMilliseconds);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the place is its key: a new object for the same folder asks nothing again
  }, [key, evidenceOf]);
  if (place === undefined) {
    return { kind: "none" };
  }
  if (told === undefined || told.key !== key) {
    return { kind: "checking", place };
  }
  return told.evidence === undefined
    ? { kind: "none" }
    : { kind: "told", place, evidence: told.evidence };
}
