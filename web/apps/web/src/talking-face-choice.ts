// SPDX-License-Identifier: MPL-2.0

/**
 * Whether this browser shows who talks over the film in Watch Together (talking-face-shown.tsx, R57):
 * shown unless its person turned it off in the session sheet, some finding the face distracting (the
 * owner, 2026-12-22; D798). A property of the screen watched, as magnification is: kept in this
 * browser's storage (client-keys.ts), only while off.
 */

import { useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";

/** The storage key kept while the face is not shown (client-keys.ts); none kept is shown. */
export const isTalkingFaceHiddenKey = "orpheum.together.isTalkingFaceHidden";

/** The choice as last read or made, read from storage once. */
let isKnownShown: boolean | undefined;

/** Who is told of a new choice. */
const listeners = new Set<() => void>();

/** Whether this browser shows who talks. */
function isTalkingFaceShown(storage: () => StringStorage = browserStorage): boolean {
  isKnownShown ??= storage().getItem(isTalkingFaceHiddenKey) !== "1";
  return isKnownShown;
}

/** Keeps whether this browser shows who talks, and tells whoever listens. */
export function showTalkingFace(
  isShown: boolean,
  storage: () => StringStorage = browserStorage,
): void {
  if (isShown) {
    storage().removeItem(isTalkingFaceHiddenKey);
  } else {
    storage().setItem(isTalkingFaceHiddenKey, "1");
  }
  isKnownShown = isShown;
  for (const listener of listeners) {
    listener();
  }
}

/** Tells listener of each new choice; returns the stopping. */
function listenToTheChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether this browser shows who talks, drawn again as it changes. */
export function useIsTalkingFaceShown(): boolean {
  return useSyncExternalStore(listenToTheChoice, () => isTalkingFaceShown());
}

/** Forgets what was read, for a test's next storage. */
export function forgetTalkingFaceChoice(): void {
  isKnownShown = undefined;
}
