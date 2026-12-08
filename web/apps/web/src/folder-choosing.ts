// SPDX-License-Identifier: MPL-2.0

import { useEffect, useLayoutEffect, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * What Choose (file-browser-choose.tsx) does by itself as it moves among a machine's folders: up from
 * a folder that has gone, and the Go to field's text selected as it opens.
 */

/** Where Choose stands in a folder, for useGoesUpFromAGoneFolder. */
export interface FolderStanding<At> {
  /** Whether the folder Choose was opened at has gone. */
  readonly isGone: boolean;
  /** The folder above it, inside the place; undefined at the place's own folder. */
  readonly above: string | undefined;
  /** Where Choose is. */
  readonly at: At;
}

/**
 * Goes up, with onGo, from a folder Choose was opened at that has gone, to the folder above it, until
 * one is there (D539 §2).
 */
export function useGoesUpFromAGoneFolder<At extends { readonly path: string }>(
  { isGone, above, at }: FolderStanding<At>,
  onGo: (at: At) => void,
): void {
  useEffect(() => {
    if (isGone && above !== undefined) {
      onGo({ ...at, path: above });
    }
  }, [isGone, above, at, onGo]);
}

/**
 * Focuses the first field of the form of formRef as it opens, its text selected, so typing replaces
 * it: Go to opens filled with where Choose is.
 */
export function useSelectsTheFieldAtOpen(formRef: RefObject<HTMLFormElement | null>): void {
  useLayoutEffect(() => {
    const field = formRef.current?.querySelector("input");
    focusWithTheBrowsersRing(field);
    field?.select();
  }, [formRef]);
}
