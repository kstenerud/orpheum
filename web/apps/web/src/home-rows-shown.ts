// SPDX-License-Identifier: MPL-2.0

/**
 * Which of Home's rows this device last showed, by their kinds alone, never what was in them, so the
 * next visit draws those rows' headings with waiting posters from its first frame until GET /home
 * answers: every row arrived at once after the read, on an empty page (the owner, 2026-11-28). A
 * device that remembers nothing draws as it did.
 */

import { useEffect, useState } from "react";

import { browserStorage } from "./browser-storage.ts";
import type { Resource } from "./resource.ts";
import type { HomeRows } from "./continue-watching.tsx";

/** The key this device keeps the kinds under (client-keys.ts). */
export const homeRowsShownKey = "orpheum.home.rowsShown";

/** A row of Home's, in Home's order: Continue Watching, Next Up, the newest films, the newest series. */
export type HomeRowKind = "continueWatching" | "nextUp" | "film" | "series";

/** Home's rows in their order. */
const homeRowOrder: readonly HomeRowKind[] = ["continueWatching", "nextUp", "film", "series"];

/** The rows an answer of Home's draws: each that has something in it, in Home's order. */
export function rowsShownIn(home: HomeRows): HomeRowKind[] {
  const counts: Readonly<Record<HomeRowKind, number>> = {
    continueWatching: home.continueWatching?.length ?? 0,
    nextUp: home.nextUp?.length ?? 0,
    film: home.newestFilms?.length ?? 0,
    series: home.newestSeries?.length ?? 0,
  };
  return homeRowOrder.filter((kind) => counts[kind] > 0);
}

/** The rows this device last showed, in Home's order: none where it keeps nothing it can read. */
export function rememberedRowsShown(): HomeRowKind[] {
  const kept = browserStorage().getItem(homeRowsShownKey);
  if (kept === null) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(kept);
  } catch {
    return [];
  }
  return Array.isArray(parsed) ? homeRowOrder.filter((kind) => parsed.includes(kind)) : [];
}

/**
 * The rows this device showed when Home last drew, read once as Home opens, and the rows each answer
 * of home draws kept for the next visit.
 */
export function useRememberedRowsShown(home: Resource<HomeRows>): readonly HomeRowKind[] {
  const [remembered] = useState(rememberedRowsShown);
  useEffect(() => {
    if (home.state === "loaded") {
      browserStorage().setItem(homeRowsShownKey, JSON.stringify(rowsShownIn(home.value)));
    }
  }, [home]);
  return remembered;
}
