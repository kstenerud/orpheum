// SPDX-License-Identifier: MPL-2.0

/**
 * Which face button of a game controller is OK on this browser, as its person chose on the This
 * device page: the bottom one, the right one, or automatic, by the controller's make (input-pads.ts).
 * A pad's labels need not match the make it reports (the owner's 8BitDo SN30 Pro, 2026-10-25: in
 * X-input mode it reports an Xbox pad, its labels Nintendo's), so the choice wins over the guess. Kept
 * in this browser's storage, read by the app's navigation and by the device lab's button test alike.
 */

import { useState, useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import type { OkButton } from "./input-buttons.ts";

/** The person's choice: one of the face buttons, or automatic, by the controller's make. */
export type OkChoice = OkButton | "automatic";

/** The choices, in the order offered. */
export const okChoices: readonly OkChoice[] = ["automatic", "bottom", "right"];

/** The storage key the choice is kept under (client-keys.ts); none kept is automatic. */
export const okButtonKey = "orpheum.controller.okButton";

/** The choice a kept value says: automatic for none, or for one this release does not know. */
function choiceOf(kept: string | null): OkChoice {
  return kept === "bottom" || kept === "right" ? kept : "automatic";
}

/**
 * The choice as last read or made, read from storage once and again only as it changes: the poll
 * asks for it every frame.
 */
let known: OkChoice | undefined;

/** Who is told of a new choice. */
const listeners = new Set<() => void>();

/** Whether the choice made in another of this browser's tabs is heard (hearOtherTabs). */
let isHearingOtherTabs = false;

/** The person's choice of OK on this browser. */
export function okChoice(storage: () => StringStorage = browserStorage): OkChoice {
  if (known === undefined) {
    hearOtherTabs();
    known = choiceOf(storage().getItem(okButtonKey));
  }
  return known;
}

/**
 * Takes the choice made in another tab of this browser, which the storage event tells (this tab's
 * own are chooseOk's): what this tab read stays its choice otherwise, never read from storage again.
 */
function hearOtherTabs(): void {
  if (isHearingOtherTabs || typeof globalThis.addEventListener !== "function") {
    return;
  }
  isHearingOtherTabs = true;
  globalThis.addEventListener("storage", (event: StorageEvent) => {
    // A key of null is the whole storage cleared.
    if (event.key === okButtonKey || event.key === null) {
      known = choiceOf(event.key === null ? null : event.newValue);
      tellListeners();
    }
  });
}

/** Tells whoever listens that the choice changed. */
function tellListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** The face button the person chose as OK, or undefined for automatic. */
export function chosenOkButton(): OkButton | undefined {
  const choice = okChoice();
  return choice === "automatic" ? undefined : choice;
}

/** Keeps the person's choice of OK on this browser, and tells whoever listens. */
export function chooseOk(choice: OkChoice, storage: () => StringStorage = browserStorage): void {
  if (choice === "automatic") {
    storage().removeItem(okButtonKey);
  } else {
    storage().setItem(okButtonKey, choice);
  }
  known = choice;
  tellListeners();
}

/** Tells listener of each new choice; returns the stopping. */
export function listenToOkChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The person's choice of OK, drawn again as it changes. */
export function useOkChoice(): OkChoice {
  return useSyncExternalStore(listenToOkChoice, () => okChoice());
}

/** Whether a game controller is connected to this browser now. */
function isPadConnected(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "getGamepads" in navigator &&
    navigator.getGamepads().some((pad) => pad !== null)
  );
}

/**
 * Whether the page offers the choice of OK (D838 K74, plan 8.3): decided as the page is arrived on,
 * where a controller is connected or a choice is kept, and drawn so until the page is left, so that
 * choosing Automatic does not take the choice away under the person.
 */
export function useOkChoiceOffered(): boolean {
  const [isOffered] = useState(() => isPadConnected() || okChoice() !== "automatic");
  return isOffered;
}
