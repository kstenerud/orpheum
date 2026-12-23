// SPDX-License-Identifier: MPL-2.0

/**
 * This device's display calibration (the owner, 2026-12-23, after a Fire TV's Settings → Display →
 * Calibrate display): how far in from each edge of its screen a television that crops its picture's
 * edge (overscan) still shows it, as a percentage of the screen's size on that axis, 0 to 10 in
 * steps of 0.5. Set as `--display-inset-x` and `--display-inset-y` on the root element; nothing of
 * the interface reads them yet, how it shall being the owner's still.
 *
 * A property of this screen, not of the person: kept in this browser's storage (client-keys.ts), and
 * applied at the start of the client and of the loader (applyDisplayCalibrationHere), before either
 * draws, as the magnification is (magnification.ts). Set on the This device page, by its Calibrate
 * display (display-calibration-view.tsx).
 */

import { useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";

/** The storage key the inset is kept under (client-keys.ts); none kept is 0. */
export const displayInsetKey = "orpheum.display.insetPercent";

/** The step the inset moves by, in percent of the screen. */
export const displayInsetStepPercent = 0.5;

/** The largest inset, in percent of the screen. */
export const displayInsetMostPercent = 10;

/** Every inset there may be, 0 to the most in steps. */
const insetsPercent: readonly number[] = Array.from(
  { length: displayInsetMostPercent / displayInsetStepPercent + 1 },
  (_, index) => index * displayInsetStepPercent,
);

/** The inset a kept value says: one of the insets there may be, written as it is, else 0. */
function insetOf(kept: string | null): number {
  return insetsPercent.find((each) => String(each) === kept) ?? 0;
}

/** The inset nearest percent that there may be: on a step, and 0 to the most. */
export function steppedInsetPercent(percent: number): number {
  const stepped = Math.round(percent / displayInsetStepPercent) * displayInsetStepPercent;
  return Math.min(displayInsetMostPercent, Math.max(0, Number.isFinite(stepped) ? stepped : 0));
}

/** This device's inset at each edge, in percent of the screen. */
export function displayInsetPercent(storage: () => StringStorage = browserStorage): number {
  return insetOf(storage().getItem(displayInsetKey));
}

/**
 * Sets the inset in effect on the root: `--display-inset-x` a share of the viewport's width,
 * `--display-inset-y` of its height.
 */
export function applyDisplayCalibrationHere(
  root: HTMLElement = document.documentElement,
  storage: () => StringStorage = browserStorage,
): void {
  const inset = String(displayInsetPercent(storage));
  root.style.setProperty("--display-inset-x", `calc(${inset} * 1vw)`);
  root.style.setProperty("--display-inset-y", `calc(${inset} * 1vh)`);
}

/** Who is told of a new inset. */
const listeners = new Set<() => void>();

/**
 * Keeps percent, stepped (steppedInsetPercent), as this device's inset, none kept for 0, applies it
 * at once and tells who listens.
 */
export function setDisplayInsetPercent(
  percent: number,
  storage: () => StringStorage = browserStorage,
): void {
  const inset = steppedInsetPercent(percent);
  if (inset === 0) {
    storage().removeItem(displayInsetKey);
  } else {
    storage().setItem(displayInsetKey, String(inset));
  }
  applyDisplayCalibrationHere(document.documentElement, storage);
  for (const listener of listeners) {
    listener();
  }
}

/** Tells listener of each new inset; returns the stopping. */
function listenToDisplayInset(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** This device's inset, drawn again as it changes. */
export function useDisplayInsetPercent(): number {
  return useSyncExternalStore(listenToDisplayInset, () => displayInsetPercent());
}
