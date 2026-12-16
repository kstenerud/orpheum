// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useRef, useState } from "react";

import { firstFocusTargetIn } from "./focus-engine.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/** A server setting's row on a Settings page (server-settings.tsx): its field's save and its focus. */

/**
 * A setting's field and what saves it: the text in the field, and commit, which saves it, with save,
 * when it differs from the server's, valueText. The server's value, saved or reset, becomes the field's. Nothing saves
 * as the page closes or the person moves to another (D538 §9): what is typed and left unsaved is
 * dropped, as a form's is.
 */
export function useSavedField(
  valueText: string,
  save: (text: string) => void,
): {
  readonly text: string;
  readonly setText: (text: string) => void;
  readonly commit: (text?: string) => void;
} {
  const [fieldText, setFieldText] = useState(valueText);
  const [shownValue, setShownValue] = useState(valueText);
  if (shownValue !== valueText) {
    setShownValue(valueText);
    setFieldText(valueText);
  }
  // What the field holds and what the server holds, for the save the field's commit makes.
  const typedRef = useRef(valueText);
  const savedRef = useRef(valueText);
  useEffect(() => {
    typedRef.current = valueText;
    savedRef.current = valueText;
  }, [valueText]);
  const setText = useCallback((next: string): void => {
    typedRef.current = next;
    setFieldText(next);
  }, []);
  const commit = useCallback(
    (committed?: string): void => {
      const toSave = committed ?? typedRef.current;
      if (toSave !== savedRef.current) {
        savedRef.current = toSave;
        save(toSave);
      }
    },
    [save],
  );
  return { text: fieldText, setText, commit };
}

/**
 * Keeps focus in a setting's row as its value comes back to the default: the row's Use the default,
 * which had it as its confirm closed, goes with the value's difference, and focus would be left on
 * nothing, so it moves to the setting's control, where the next press acts on the setting.
 */
export function useFocusKeptAtTheDefault(
  rowRef: { readonly current: HTMLElement | null },
  isModified: boolean,
): void {
  const wasModifiedRef = useRef(isModified);
  useEffect(() => {
    const isNowAtTheDefault = wasModifiedRef.current && !isModified;
    wasModifiedRef.current = isModified;
    const isFocusLost = document.activeElement === null || document.activeElement === document.body;
    if (isNowAtTheDefault && isFocusLost && rowRef.current !== null) {
      focusWithTheBrowsersRing(firstFocusTargetIn(rowRef.current));
    }
  }, [rowRef, isModified]);
}

/**
 * Whether a row of a settings page, a setting's and a key's alike, is where focus arrives as the
 * page opens: the row the page's address names, and with none named the page's first (the owner,
 * 2026-11-23, revamp question 20). One rule for both lists of rows (page-duplications.test.ts).
 */
export function isArrivalRow(named: string | undefined, key: string, index: number): boolean {
  return named === undefined ? index === 0 : key === named;
}
