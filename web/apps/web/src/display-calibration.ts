// SPDX-License-Identifier: MPL-2.0

/**
 * A television's four margins, each the person's to set (D814; the owner, 2026-12-23): how far in
 * from each edge of its screen the set still shows the picture, as a percentage of the screen's
 * width (left, right) or height (top, bottom), 0 to 8, in steps of 0.5 across and 1 up and down
 * (C3), C2's 2, 2, 4 and 4 until set. What is drawn stands half a percent of the width, or one of
 * the height, inside a margin that is not 0 (C4), so one press too many cuts off nothing.
 *
 * Set on a television alone, as `--display-margin-left`, `-right`, `-top` and `-bottom` on the root
 * element in CSS px (applyDisplayCalibrationHere), which the navigation's rail, the page, the bar,
 * the alphabet, the pop-ups and the player read (D814 §2); elsewhere none is set, and each falls
 * back to its own room. A height is of the whole screen: the page's height while it was last full
 * screen, kept (fullScreenHeightKey), so a browser's bar above a page not full screen takes its own
 * height off the top margin (the owner, 2026-12-23: "measuring before fullscreen and after").
 *
 * A property of this screen, not of the person: kept in this browser's storage (client-keys.ts), and
 * applied at the start of the client and of the loader, before either draws, as the magnification is
 * (magnification.ts). Set on the Calibrate display page (calibrate-display.tsx).
 */

import { useEffect, useState } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { layoutNow } from "./layout-decision.ts";

/** An edge of the screen. */
export type Edge = "left" | "right" | "top" | "bottom";

/** The four edges, in the order their margins are said. */
const edges: readonly Edge[] = ["left", "right", "top", "bottom"];

/** A margin at each edge, in percent of the screen's width or height. */
export type Margins = Readonly<Record<Edge, number>>;

/** The margins until set (C2): careful, for a set that cuts off as much as most do. */
export const defaultMargins: Margins = { left: 2, right: 2, top: 4, bottom: 4 };

/** The step each edge's margin moves by, in percent (C3): about 10 px of a 1,920 × 1,080 screen. */
export const marginStepOf: Margins = { left: 0.5, right: 0.5, top: 1, bottom: 1 };

/** The largest margin, in percent (C3). */
export const marginMostPercent = 8;

/** Whether an edge runs across the screen, its margin a share of the height. */
function isAcross(edge: Edge): boolean {
  return edge === "top" || edge === "bottom";
}

/** The storage key the margins are kept under (client-keys.ts), as JSON; none kept is C2's. */
export const marginsKey = "orpheum.display.margins";

/**
 * The storage key the page's height while full screen is kept under, in CSS px (client-keys.ts):
 * the screen's whole height, which a page not full screen may not have.
 */
export const fullScreenHeightKey = "orpheum.display.fullScreenHeight";

/** Whether percent is a margin edge may have: on its step, from 0 to the most. */
function isMarginOf(edge: Edge, percent: unknown): percent is number {
  return (
    typeof percent === "number" &&
    percent >= 0 &&
    percent <= marginMostPercent &&
    Number.isInteger(percent / marginStepOf[edge])
  );
}

/** The margins a kept value says: all four as kept where each is one an edge may have, else C2's. */
export function marginsOf(kept: string | null): Margins {
  let read: unknown;
  try {
    read = JSON.parse(kept ?? "null");
  } catch {
    return defaultMargins;
  }
  if (typeof read !== "object" || read === null) {
    return defaultMargins;
  }
  const margin = (edge: Edge): number | undefined => {
    const value: unknown = Reflect.get(read, edge);
    return isMarginOf(edge, value) ? value : undefined;
  };
  const [left, right, top, bottom] = [
    margin("left"),
    margin("right"),
    margin("top"),
    margin("bottom"),
  ];
  if (left === undefined || right === undefined || top === undefined || bottom === undefined) {
    return defaultMargins;
  }
  return { left, right, top, bottom };
}

/** The margin nearest percent that edge may have: on its step, from 0 to the most. */
export function steppedMargin(edge: Edge, percent: number): number {
  const step = marginStepOf[edge];
  const stepped = Math.round(percent / step) * step;
  return Math.min(marginMostPercent, Math.max(0, Number.isFinite(stepped) ? stepped : 0));
}

/** This device's margins: those kept, else C2's. */
export function displayMargins(storage: () => StringStorage = browserStorage): Margins {
  return marginsOf(storage().getItem(marginsKey));
}

/** The page's size, in CSS px, and the screen's height as last measured full screen, if it was. */
export interface PageSize {
  readonly width: number;
  readonly height: number;
  readonly fullScreenHeight?: number | undefined;
}

/**
 * The distance from each edge of the page to its margin, in CSS px, plus room, a share of the width
 * across and of the height up and down, at an edge whose margin is not 0: a margin of the page's
 * width, or of the screen's whole height; the top less the height of a browser's bar above the page,
 * which is the screen's height that the page does not have.
 */
function edgesPx(
  margins: Margins,
  size: PageSize,
  room: { readonly across: number; readonly upDown: number },
): Record<Edge, number> {
  const screenHeight = size.fullScreenHeight ?? size.height;
  const bar = Math.max(0, screenHeight - size.height);
  const px = (edge: Edge): number => {
    const percent = margins[edge];
    if (percent === 0) {
      return 0;
    }
    return isAcross(edge)
      ? ((percent + room.upDown) / 100) * screenHeight
      : ((percent + room.across) / 100) * size.width;
  };
  return {
    left: px("left"),
    right: px("right"),
    top: Math.max(0, px("top") - bar),
    bottom: px("bottom"),
  };
}

/** The distance from each edge of the page to what is drawn, in CSS px: its margin and C4's room. */
export function marginsPx(margins: Margins, size: PageSize): Record<Edge, number> {
  return edgesPx(margins, size, { across: 0.5, upDown: 1 });
}

/** The distance from each edge of the page to its margin alone, in CSS px: where an arrow's tip is (C8). */
export function marginTipsPx(margins: Margins, size: PageSize): Record<Edge, number> {
  return edgesPx(margins, size, { across: 0, upDown: 0 });
}

/** The screen's height as last measured full screen, kept, if it was. */
function keptFullScreenHeight(storage: () => StringStorage): number | undefined {
  const kept = Number(storage().getItem(fullScreenHeightKey) ?? "none");
  return Number.isFinite(kept) && kept > 0 ? kept : undefined;
}

/** Whether the page is full screen now. */
function isFullScreen(): boolean {
  return document.fullscreenElement instanceof Element;
}

/**
 * This page's size, the screen's whole height kept as the page measures it full screen, so that it
 * is known once the page leaves.
 */
function displayPageSizeHere(storage: () => StringStorage = browserStorage): PageSize {
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  if (isFullScreen() && height > 0) {
    storage().setItem(fullScreenHeightKey, String(height));
    return { width, height, fullScreenHeight: height };
  }
  return { width, height, fullScreenHeight: keptFullScreenHeight(storage) };
}

/** The distance from each edge of this page to what is drawn on it, in CSS px (marginsPx). */
function displayMarginsPxHere(
  margins: Margins = displayMargins(),
  storage: () => StringStorage = browserStorage,
): Record<Edge, number> {
  return marginsPx(margins, displayPageSizeHere(storage));
}

/**
 * The distance from this page's bottom edge to what is drawn above it, in CSS px, on a television;
 * none elsewhere, where no margin is set: a page's caption over a film stands above it (D814 C14).
 */
export function displayMarginBelowHere(): number {
  return layoutNow().form === "television" ? displayMarginsPxHere().bottom : 0;
}

/** Whether the window's resizing and full screen's changing are listened to yet. */
let isWatchingPage = false;

/**
 * Sets the margins in effect on the root, on a television (`--display-margin-<edge>`, in CSS px),
 * and again as the window resizes or full screen changes; elsewhere removes them.
 */
export function applyDisplayCalibrationHere(
  root: HTMLElement = document.documentElement,
  storage: () => StringStorage = browserStorage,
): void {
  const isTelevision = layoutNow().form === "television";
  const px = isTelevision ? displayMarginsPxHere(displayMargins(storage), storage) : undefined;
  for (const edge of edges) {
    const name = `--display-margin-${edge}`;
    if (px === undefined) {
      root.style.removeProperty(name);
    } else {
      root.style.setProperty(name, `${String(Math.round(px[edge]))}px`);
    }
  }
  if (isTelevision && !isWatchingPage && root === document.documentElement) {
    isWatchingPage = true;
    const again = (): void => {
      applyDisplayCalibrationHere();
      tellListeners();
    };
    globalThis.addEventListener("resize", again);
    document.addEventListener("fullscreenchange", again);
  }
}

/** Who is told of new margins, or a page whose margins in px changed. */
const listeners = new Set<() => void>();

/** Tells who listens that the margins changed. */
function tellListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Keeps margins as this device's, none for C2's, applies them at once and tells who listens. */
export function setDisplayMargins(
  margins: Margins,
  storage: () => StringStorage = browserStorage,
): void {
  const kept: Margins = {
    left: steppedMargin("left", margins.left),
    right: steppedMargin("right", margins.right),
    top: steppedMargin("top", margins.top),
    bottom: steppedMargin("bottom", margins.bottom),
  };
  if (edges.every((edge) => kept[edge] === defaultMargins[edge])) {
    storage().removeItem(marginsKey);
  } else {
    storage().setItem(marginsKey, JSON.stringify(kept));
  }
  applyDisplayCalibrationHere(document.documentElement, storage);
  tellListeners();
}

/** Tells listener of new margins; returns the stopping. */
export function listenToDisplayMargins(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** This page's size (displayPageSizeHere), drawn again as the window resizes or full screen changes. */
export function useDisplayPageSize(): PageSize {
  const [size, setSize] = useState(() => displayPageSizeHere());
  useEffect(() => {
    const measure = (): void => {
      setSize(displayPageSizeHere());
    };
    globalThis.addEventListener("resize", measure);
    document.addEventListener("fullscreenchange", measure);
    return () => {
      globalThis.removeEventListener("resize", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, []);
  return size;
}
