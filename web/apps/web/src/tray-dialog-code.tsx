// SPDX-License-Identifier: MPL-2.0

import type { CastDialog as CastDialogComponent } from "./cast-dialog.tsx";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";
import { isTogetherDialogLoaded, preloadTogetherDialog } from "./together-dialog-code.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";

const loadCastDialog = async (): Promise<{ default: typeof CastDialogComponent }> => ({
  default: (await import("./cast-dialog.tsx")).CastDialog,
});

/**
 * The two dialogs that start a cast and a Watch Together session (D384 §2, D722 §6; the status
 * tray's, until its signs left it), each in a chunk of its own, as a later screen's code is
 * (later-screens.tsx), shown in a LaterScreen: the casting and Watch Together code each holds is no
 * part of the script every page loads first. Their code is loaded ahead once the first page has
 * shown and the browser is idle (useLoadsStartDialogsAhead, session-card-open.ts), so a first press opens the dialog at
 * once: it had shown "Loading…" in place of the sign until the code came (the owner, 2026-11-03,
 * plans/toolkit.md item 10). Kept apart from later-screens.tsx, whose screens draw the shell that
 * loads them ahead.
 *
 * Watch Together's is in together-dialog-code.tsx, which a title's page and the sign over the film import
 * (D433).
 * Cast's is `let`, not `const`, for resetTrayDialogsForTests, as later-screens.tsx's are.
 */
let castDialog = preloadableScreen("cast-dialog", loadCastDialog);
export let CastDialog: ScreenOf<typeof CastDialogComponent> = castDialog.component;

/** Loads both dialogs' code ahead, once per page load; a failure is left to the press. */
export async function preloadTrayDialogs(): Promise<void> {
  await Promise.all([castDialog.preload(), preloadTogetherDialog()]);
}

/** Whether both dialogs' code has loaded, so a press opens either at once. */
export function areTrayDialogsLoaded(): boolean {
  return castDialog.isLoaded() && isTogetherDialogLoaded();
}

/**
 * Test-only: gives Cast's dialog a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetTrayDialogsForTests(): void {
  castDialog = preloadableScreen("cast-dialog", loadCastDialog);
  CastDialog = castDialog.component;
}
resetOnEachTestMount(resetTrayDialogsForTests);
