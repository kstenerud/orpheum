// SPDX-License-Identifier: MPL-2.0

/**
 * This device's magnification (the owner, 2026-12-12): the factor by which it draws the whole interface, set as the
 * root element's font size, a percentage, so the person's own browser text size still counts. Every
 * size of the interface is in rem (tokens.css), so posters, text and controls scale together, and a
 * television's large posters (the owner, 2026-12-12: a 65-inch TV showed a row and a half of
 * posters) shrink until more rows fit. Only hairlines and the media queries' breakpoints are in px.
 * The film's picture and its subtitles are sized from the picture (page-caption.ts), never from the
 * root, so they do not follow it.
 *
 * A property of this screen, not of the person: kept in this browser's storage (client-keys.ts), and
 * applied at the start of the client and of the loader (applyMagnificationHere), before either draws,
 * the sign-in's pages too. Set on the This device page or from the gear of a page of posters (magnification-setting.tsx), it
 * takes effect at once.
 */

import { useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { isOnTelevision } from "./input-mode.ts";

/**
 * The least magnification a person may set, in percent of the browser's own text size: half, under
 * which a television's smallest text is past reading (at 70% it was under 10 px of a Fire TV's 960),
 * so no one sets a page they cannot read their way back from (the owner, 2026-12-13).
 */
export const leastMagnification = 50;

/** The most a person may set: twice the browser's own text size. */
export const mostMagnification = 200;

/** How far one step of the setting's − and + moves it, in percent (the owner, 2026-12-13). */
export const magnificationStep = 5;

/** A magnification, in percent: a whole number from leastMagnification to mostMagnification. */
export type Magnification = number;

/** The person's choice: one of the magnifications, or automatic, by the kind of device. */
export type MagnificationChoice = Magnification | "automatic";

/** The kinds of device whose magnification differs by default. */
export type DeviceKind = "television" | "other";

/**
 * The magnification of each kind of device whose person chose none: a television's page is small in
 * CSS px for its size across a room (a Fire TV's Silk, 960 by 540), so its posters were drawn huge.
 * A first guess for the owner to tune on the devices (the owner, 2026-12-12).
 */
export const automaticMagnificationOf: Readonly<Record<DeviceKind, Magnification>> = {
  television: 80,
  other: 100,
};

/** The storage key the choice is kept under (client-keys.ts); none kept is automatic. */
export const magnificationKey = "orpheum.magnification";

/** The kind of device this browser runs on. */
function deviceKindHere(): DeviceKind {
  return isOnTelevision() ? "television" : "other";
}

/** The magnification automatic stands for on this device. */
export function automaticMagnification(): Magnification {
  return automaticMagnificationOf[deviceKindHere()];
}

/** The choice a kept value says: automatic for none, or for what is no magnification a person may set. */
function choiceOf(kept: string | null): MagnificationChoice {
  const percent = Number(kept ?? "none");
  const isOne =
    Number.isInteger(percent) && percent >= leastMagnification && percent <= mostMagnification;
  return isOne ? percent : "automatic";
}

/** The person's choice of magnification on this browser. */
export function magnificationChoice(
  storage: () => StringStorage = browserStorage,
): MagnificationChoice {
  return choiceOf(storage().getItem(magnificationKey));
}

/** The magnification in effect on this browser: the one chosen, else automatic's. */
export function magnificationInEffect(
  storage: () => StringStorage = browserStorage,
): Magnification {
  const choice = magnificationChoice(storage);
  return choice === "automatic" ? automaticMagnification() : choice;
}

/**
 * A television's page margin at each side (D692): a share of the screen's width, not a size the
 * magnification scales, since a panel that trims its picture's edges trims a share of it. At 80% the
 * margin in rem was 19 of Silk's 960 px, and the owner's panel cut the focus ring and the first
 * poster at its left edge (the owner, 2026-12-13). The owner's choice, 3%.
 */
export const televisionPageMargin = "3vw";

/**
 * Draws the page at the magnification in effect: the root element's font size, and on a television
 * the page's side margin (`--space-page`, tokens.css) as a share of the screen.
 */
export function applyMagnificationHere(
  root: HTMLElement = document.documentElement,
  storage: () => StringStorage = browserStorage,
): void {
  root.style.setProperty("font-size", `${String(magnificationInEffect(storage))}%`);
  if (deviceKindHere() === "television") {
    root.style.setProperty("--space-page", televisionPageMargin);
  } else {
    root.style.removeProperty("--space-page");
  }
}

/** Who is told of a new choice. */
const listeners = new Set<() => void>();

/** Keeps the person's choice on this browser, draws the page at it at once, and tells who listens. */
export function chooseMagnification(
  choice: MagnificationChoice,
  storage: () => StringStorage = browserStorage,
): void {
  if (choice === "automatic") {
    storage().removeItem(magnificationKey);
  } else {
    storage().setItem(magnificationKey, String(choice));
  }
  applyMagnificationHere(document.documentElement, storage);
  for (const listener of listeners) {
    listener();
  }
}

/** Tells listener of each new choice; returns the stopping. */
function listenToMagnification(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The person's choice of magnification, drawn again as it changes. */
export function useMagnificationChoice(): MagnificationChoice {
  return useSyncExternalStore(listenToMagnification, () => magnificationChoice());
}
