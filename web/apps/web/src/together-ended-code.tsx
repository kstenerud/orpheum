// SPDX-License-Identifier: MPL-2.0

import { Suspense, type ComponentProps, type JSX } from "react";

import { resetOnEachTestMount } from "./screen-code-load.ts";
import { preloadableScreen, ScreenCodeCatch, type ScreenOf } from "./screen-load.tsx";
import type { SessionEndedDialog as SessionEndedDialogComponent } from "./together-ended.tsx";

const loadSessionEndedDialog = async (): Promise<{
  default: typeof SessionEndedDialogComponent;
}> => ({
  default: (await import("./together-ended.tsx")).SessionEndedDialog,
});

// `let`, not `const`, for resetSessionEndedDialogForTests, as later-screens.tsx's are.
let sessionEndedDialog = preloadableScreen("session-ended-dialog", loadSessionEndedDialog);
let LoadedDialog: ScreenOf<typeof SessionEndedDialogComponent> = sessionEndedDialog.component;

/**
 * The pop-up that tells a guest their host ended the session (together-ended.tsx), in a chunk of its
 * own, as the bar of what plays elsewhere is (now-playing-code.tsx): the shell's notice
 * (notice-note.tsx) draws it for a guest signed in, and a link guest's page (together-viewer-outside.tsx)
 * for one by link alone, and its chip, title read and player icon are no part of the script every page
 * loads first. Nothing is in its place while its code loads.
 */
export function SessionEndedDialog(
  props: ComponentProps<typeof SessionEndedDialogComponent>,
): JSX.Element {
  return (
    <ScreenCodeCatch resetKey="session-ended-dialog">
      <Suspense fallback={null}>
        <LoadedDialog {...props} />
      </Suspense>
    </ScreenCodeCatch>
  );
}

/**
 * Test-only: gives the pop-up a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetSessionEndedDialogForTests(): void {
  sessionEndedDialog = preloadableScreen("session-ended-dialog", loadSessionEndedDialog);
  LoadedDialog = sessionEndedDialog.component;
}
resetOnEachTestMount(resetSessionEndedDialogForTests);
