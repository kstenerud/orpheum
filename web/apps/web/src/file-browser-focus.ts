// SPDX-License-Identifier: MPL-2.0

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * Where focus goes in the file browser (file-browser.tsx, D539): the row it arrives on as a folder is
 * drawn, and the row it rests on long enough for the side panel to show it.
 */

/** How long focus rests on a row before the side panel shows it (D539 §5). */
export const sidePanelRestMs = 150;

/**
 * Focuses a folder's arrival row once its rows are drawn, each time what is shown changes: the row
 * with arrivalKey, else the first, else a state's first button, else (a folder with nothing in it
 * and nothing to press) the dialog's main button or the path bar's first, so focus never lands on
 * nothing (D539 §4); only where focus is inside the browser, in the dialog around it, or nowhere,
 * so it never takes focus from elsewhere on a page.
 */
export function useArrival(
  rootRef: RefObject<HTMLDivElement | null>,
  shownKey: string,
  arrivalKey: string | undefined,
): void {
  const arrivalRef = useRef(arrivalKey);
  useLayoutEffect(() => {
    arrivalRef.current = arrivalKey;
  });
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root !== null && isFocusOurs(root)) {
      focusWithTheBrowsersRing(arrivalIn(root, arrivalRef.current));
    }
  }, [rootRef, shownKey]);
}

/** Whether focus is inside the browser, in the dialog around it, or nowhere. */
function isFocusOurs(root: HTMLElement): boolean {
  const focused = document.activeElement;
  const around = root.closest("dialog") ?? root;
  return (
    focused === null ||
    focused === document.body ||
    around.contains(focused) ||
    !focused.isConnected
  );
}

/** Where focus arrives in the browser at root: see useArrival. */
function arrivalIn(root: HTMLElement, arrivalKey: string | undefined): HTMLElement | null {
  const around = root.closest("dialog") ?? root;
  const rows = [...root.querySelectorAll<HTMLElement>(".file-browser__row")];
  return (
    rows.find((row) => row.dataset["rowKey"] === arrivalKey) ??
    rows[0] ??
    root.querySelector<HTMLElement>(".file-browser__shown button") ??
    around.querySelector<HTMLElement>(
      ".modal-dialog__foot .action-row__buttons > button:last-child",
    ) ??
    root.querySelector<HTMLElement>(".file-browser__bar button")
  );
}

/** A row focus rested on for sidePanelRestMs, told to onRested; a move before then starts again. */
export function useRest<Row>(onRested: (row: Row | undefined) => void): (row: Row) => void {
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return (row) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onRested(row);
    }, sidePanelRestMs);
  };
}
