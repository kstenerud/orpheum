// SPDX-License-Identifier: MPL-2.0

/**
 * This device's poster magnification (the owner, 2026-12-13; look 1 of the posters-a-row design
 * cycle): how many posters cross its whole screen in a row, from which a poster's width follows and
 * from that the text under it, and nothing else of the page. Set as `--poster-width` on the root
 * element (tokens.css, poster-row.css, browse.css). The width is of the screen, not the window: a
 * narrower window shows fewer posters of the same size.
 *
 * A property of this screen, not of the person: kept in this browser's storage (client-keys.ts), and
 * applied at the start of the client and of the loader (applyMagnificationHere), before either draws.
 * Set on the This device page or from the gear of a page of posters (magnification-setting.tsx).
 */

import { useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { isOnTelevision, isTouchPointer } from "./input-mode.ts";

/** The kinds of device whose posters a row differ. */
export type DeviceKind = "phone" | "tablet" | "television" | "desktop";

/** The fewest, the device's own and the most posters a row of one kind of device. */
export interface PostersARowRange {
  readonly fewest: number;
  readonly own: number;
  readonly most: number;
}

/**
 * The posters a row of each kind of device, across its whole screen (the owner, 2026-12-13, from
 * looking at each; a tablet's is the lead's guess, the owner having none).
 */
export const postersARowOf: Readonly<Record<DeviceKind, PostersARowRange>> = {
  phone: { fewest: 2, own: 3, most: 5 },
  tablet: { fewest: 3, own: 5, most: 8 },
  television: { fewest: 4, own: 7, most: 11 },
  desktop: { fewest: 5, own: 9, most: 14 },
};

/** A count of posters a row. */
export type Magnification = number;

/** The person's choice: a count of posters a row, or automatic, the device's own. */
export type MagnificationChoice = Magnification | "automatic";

/** The storage key the choice is kept under (client-keys.ts); none kept is automatic. */
export const postersARowKey = "orpheum.magnification.postersARow";

/** The short side under which a device pressed by finger is a phone, in CSS px. */
const tabletShortSide = 600;

/** The kind of device this browser runs on. */
export function deviceKindHere(): DeviceKind {
  if (isOnTelevision()) {
    return "television";
  }
  if (!isTouchPointer()) {
    return "desktop";
  }
  const { width, height } = globalThis.screen;
  return Math.min(width, height) < tabletShortSide ? "phone" : "tablet";
}

/** The range of posters a row on this device. */
export function postersARowHere(): PostersARowRange {
  return postersARowOf[deviceKindHere()];
}

/** The count automatic stands for on this device. */
export function automaticMagnification(): Magnification {
  return postersARowHere().own;
}

/** The choice a kept value says: automatic for none, or for what is no count this device may show. */
function choiceOf(kept: string | null): MagnificationChoice {
  const count = Number(kept ?? "none");
  const { fewest, most } = postersARowHere();
  return Number.isInteger(count) && count >= fewest && count <= most ? count : "automatic";
}

/** The person's choice of posters a row on this browser. */
export function magnificationChoice(
  storage: () => StringStorage = browserStorage,
): MagnificationChoice {
  return choiceOf(storage().getItem(postersARowKey));
}

/** The posters a row in effect on this browser: the count chosen, else the device's own. */
export function magnificationInEffect(
  storage: () => StringStorage = browserStorage,
): Magnification {
  const choice = magnificationChoice(storage);
  return choice === "automatic" ? automaticMagnification() : choice;
}

/**
 * A television's page margin at each side (D692): a share of the screen's width, since a panel that
 * trims its picture's edges trims a share of it. 2.5%, the margin its navigation's rail keeps at
 * the left (D722 §11, answer 15), where it was the owner's 3%.
 */
export const televisionPageMargin = "2.5vw";

/**
 * What of a television's width a row of posters does not have, as shares of it: the page's margin
 * (televisionPageMargin) and the navigation's rail at the left (navigation-television.css's
 * `--navigation-rail-width`, a justified copy a stylesheet cannot share).
 */
const televisionShares = { margin: 0.025, rail: 128 / 1920 };

/**
 * What of a kind of device's screen a row of posters does not have, and the gap between two, in rem.
 * The gutter is the alphabet rail's at its widest (browse.css: it grows with the window's height), so
 * the count fits on any window as tall; a shorter one spreads the spare room between the posters.
 * The rail is the navigation's at the page's left (tokens.css's `--navigation-rail-width`, a
 * justified copy a stylesheet cannot share), where the kind's own form has one: the counts stay as
 * they were and the posters give up its width between them (D722 §13). A television's margin and
 * rail are shares of its width (televisionShares), so none in rem here.
 */
const rowRoomOf: Readonly<
  Record<DeviceKind, { margin: number; gutter: number; gap: number; rail: number }>
> = {
  phone: { margin: 1, gutter: 3.5, gap: 0.5, rail: 0 },
  tablet: { margin: 1.5, gutter: 4, gap: 0.75, rail: 4.75 },
  television: { margin: 0, gutter: 4, gap: 0.75, rail: 0 },
  desktop: { margin: 2, gutter: 4, gap: 0.75, rail: 4.75 },
};

/**
 * The width the count is of, in CSS px: the whole screen's, not the window's, so a window resized
 * or a phone turned keeps its posters' size (the owner, 2026-12-13): a phone's or a tablet's short
 * side, a television's page, a desktop's screen.
 */
function referenceWidth(kind: DeviceKind): number {
  const { width, height } = globalThis.screen;
  if (kind === "television") {
    return document.documentElement.clientWidth;
  }
  return kind === "desktop" ? width : Math.min(width, height);
}

/** A poster's width in CSS px where count of them cross a listing on the whole screen of kind. */
export function posterWidth(count: number, kind: DeviceKind, rem: number): number {
  const across = referenceWidth(kind);
  const room = rowRoomOf[kind];
  const isTelevision = kind === "television";
  const margin = isTelevision ? across * televisionShares.margin : room.margin * rem;
  const rail = isTelevision ? across * televisionShares.rail : room.rail * rem;
  const taken = (room.gutter + (count - 1) * room.gap) * rem;
  const free = across - margin - rail - taken;
  return Math.floor(free / count);
}

/**
 * A television's text under a poster (tokens.css): 18 px at its own seven a row and up to 24 at
 * fewer; from eight a row on it shrinks with the poster, by the share 18 px is of the poster's width
 * at seven a row on a 960-pixel page beside the navigation's rail (105 px, D722 §11), down to 11 px (the owner, 2026-12-13, on a 32-inch
 * television: "it needs to shrink some as the number of posters increases, starting at 8").
 */
const televisionCaption: readonly (readonly [string, string])[] = [
  ["--poster-caption-least", "0.6875rem"],
  ["--poster-caption-own", "1.125rem"],
  ["--poster-caption-most", "1.5rem"],
  ["--poster-caption-share", "0.1715"],
];

/** Whether the window's resizing is listened to yet. */
let isWatchingResize = false;

/**
 * Draws the page's posters at the width the count in effect gives (`--poster-width` on the root),
 * and on a television the page's side margin (`--space-page`, tokens.css) as a share of the screen
 * and its caption's larger sizes.
 */
export function applyMagnificationHere(
  root: HTMLElement = document.documentElement,
  storage: () => StringStorage = browserStorage,
): void {
  const kind = deviceKindHere();
  const fontSize = Number.parseFloat(getComputedStyle(root).fontSize);
  // 16 px where the page has no size yet to read: none drawn, as in a test's document.
  const rem = Number.isNaN(fontSize) || fontSize === 0 ? 16 : fontSize;
  const width = posterWidth(magnificationInEffect(storage), kind, rem);
  root.style.setProperty("--poster-width", `${String(width)}px`);
  if (kind === "television") {
    root.style.setProperty("--space-page", televisionPageMargin);
    for (const [name, value] of televisionCaption) {
      root.style.setProperty(name, value);
    }
  } else {
    root.style.removeProperty("--space-page");
    for (const [name] of televisionCaption) {
      root.style.removeProperty(name);
    }
  }
  if (!isWatchingResize && root === document.documentElement) {
    isWatchingResize = true;
    globalThis.addEventListener("resize", () => {
      applyMagnificationHere();
    });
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
    storage().removeItem(postersARowKey);
  } else {
    storage().setItem(postersARowKey, String(choice));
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
