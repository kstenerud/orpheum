// SPDX-License-Identifier: MPL-2.0

import type { SessionSheet as SessionSheetComponent } from "./session-sheet.tsx";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";

/**
 * The session sheet (D752 §4), where a cast and a Watch Together session start, in a chunk of its own,
 * as a later screen's code is (later-screens.tsx), shown in a LaterScreen: the casting and Watch
 * Together code it holds is no part of the script every page loads first. Its code is loaded ahead
 * once the first page has shown and the browser is idle (useLoadsStartDialogsAhead,
 * session-panel-open.ts), so a first press opens it at once: it had shown "Loading…" in place of the
 * sign until the code came (the owner, 2026-11-03, plans/toolkit.md item 10). Kept apart from
 * later-screens.tsx, whose screens draw the shell that loads them ahead.
 *
 * The sheet's is `let`, not `const`, for resetStartDialogsForTests, as later-screens.tsx's are.
 */
const loadSessionSheet = async (): Promise<{ default: typeof SessionSheetComponent }> => ({
  default: (await import("./session-sheet.tsx")).SessionSheet,
});

let sessionSheet = preloadableScreen("session-sheet", loadSessionSheet);
/** The session sheet (session-sheet.tsx), which the bar's chips open (D752 §4). */
export let SessionSheet: ScreenOf<typeof SessionSheetComponent> = sessionSheet.component;

/** Loads the sheet's code ahead, once per page load; a failure is left to the press. */
export async function preloadStartDialogs(): Promise<void> {
  await sessionSheet.preload();
}

/** Whether the sheet's code has loaded, so a press opens it at once. */
export function areStartDialogsLoaded(): boolean {
  return sessionSheet.isLoaded();
}

/**
 * Test-only: gives the sheet a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetStartDialogsForTests(): void {
  sessionSheet = preloadableScreen("session-sheet", loadSessionSheet);
  SessionSheet = sessionSheet.component;
}
resetOnEachTestMount(resetStartDialogsForTests);
