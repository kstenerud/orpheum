// SPDX-License-Identifier: MPL-2.0

import type { CastDialog as CastDialogComponent } from "./cast-dialog.tsx";
import type { SessionSheet as SessionSheetComponent } from "./session-sheet.tsx";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";
import { isTogetherDialogLoaded, preloadTogetherDialog } from "./together-dialog-code.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";

const loadCastDialog = async (): Promise<{ default: typeof CastDialogComponent }> => ({
  default: (await import("./cast-dialog.tsx")).CastDialog,
});

/**
 * The two dialogs that start a cast and a Watch Together session (D384 §2, D722 §6), each in a chunk of its own, as a later screen's code is
 * (later-screens.tsx), shown in a LaterScreen: the casting and Watch Together code each holds is no
 * part of the script every page loads first. Their code is loaded ahead once the first page has
 * shown and the browser is idle (useLoadsStartDialogsAhead, session-panel-open.ts), so a first press opens the dialog at
 * once: it had shown "Loading…" in place of the sign until the code came (the owner, 2026-11-03,
 * plans/toolkit.md item 10). Kept apart from later-screens.tsx, whose screens draw the shell that
 * loads them ahead.
 *
 * Watch Together's is in together-dialog-code.tsx, which a title's page and the sign over the film import
 * (D433). The session sheet's (D752 §4) is here, beside Cast's, whose code it draws: put in
 * together-dialog-code.tsx, it took that file and screen-load.tsx out of the client's entry into a
 * chunk of their own, every page 2 kB heavier gzipped (2026-12-19).
 * Cast's is `let`, not `const`, for resetStartDialogsForTests, as later-screens.tsx's are.
 */
const loadSessionSheet = async (): Promise<{ default: typeof SessionSheetComponent }> => ({
  default: (await import("./session-sheet.tsx")).SessionSheet,
});

let castDialog = preloadableScreen("cast-dialog", loadCastDialog);
export let CastDialog: ScreenOf<typeof CastDialogComponent> = castDialog.component;
let sessionSheet = preloadableScreen("session-sheet", loadSessionSheet);
/** The session sheet (session-sheet.tsx), which the bar's chips open (D752 §4). */
export let SessionSheet: ScreenOf<typeof SessionSheetComponent> = sessionSheet.component;

/** Loads the dialogs' and the sheet's code ahead, once per page load; a failure is left to the press. */
export async function preloadStartDialogs(): Promise<void> {
  await Promise.all([castDialog.preload(), sessionSheet.preload(), preloadTogetherDialog()]);
}

/** Whether the dialogs' and the sheet's code has loaded, so a press opens any at once. */
export function areStartDialogsLoaded(): boolean {
  return castDialog.isLoaded() && sessionSheet.isLoaded() && isTogetherDialogLoaded();
}

/**
 * Test-only: gives Cast's dialog a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetStartDialogsForTests(): void {
  castDialog = preloadableScreen("cast-dialog", loadCastDialog);
  CastDialog = castDialog.component;
  sessionSheet = preloadableScreen("session-sheet", loadSessionSheet);
  SessionSheet = sessionSheet.component;
}
resetOnEachTestMount(resetStartDialogsForTests);
