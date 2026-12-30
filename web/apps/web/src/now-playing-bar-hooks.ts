// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of now-playing-bar.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./now-playing-words.ts";
import { useRoute } from "./services.ts";

/**
 * Whether the page is the Play page of fileId, the film the bar plays, here or on a cast's receiver
 * through its remote. There the player's controls are the bar expanded (R40): its own transport,
 * timeline and menus, so the bar draws Talk and its pill alone, and the page has one transport, not
 * the player's and the bar's (the revamp's final measurement, 2026-12-20; D766, Unchanged).
 */
export function useIsOnThePlayerOf(fileId: number): boolean {
  const route = useRoute();
  return route.screen === "play" && route.fileId === fileId;
}
