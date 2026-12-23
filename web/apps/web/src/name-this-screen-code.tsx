// SPDX-License-Identifier: MPL-2.0

import { Suspense, type JSX } from "react";

import { isOnTelevision } from "./input-mode.ts";
import type { NameThisScreenOf as NameThisScreenOfComponent } from "./name-this-screen.tsx";
import { useLive } from "./page-live.ts";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { preloadableScreen, ScreenCodeCatch, type ScreenOf } from "./screen-load.tsx";

const loadNameThisScreenOf = async (): Promise<{
  default: typeof NameThisScreenOfComponent;
}> => ({
  default: (await import("./name-this-screen.tsx")).NameThisScreenOf,
});

// `let`, not `const`, for resetNameThisScreenForTests, as later-screens.tsx's are.
let nameThisScreenOf = preloadableScreen("name-this-screen", loadNameThisScreenOf);
let LoadedNameThisScreenOf: ScreenOf<typeof NameThisScreenOfComponent> = nameThisScreenOf.component;

/**
 * The device of the person's own that this device's cast was taken by, which Name this screen may
 * ask of; undefined while it sends none, before it is taken, to a guest receiver (a Chromecast,
 * named by itself), or on a television, with no keyboard to type on (R22).
 */
function useScreenTakingTheCast(): number | undefined {
  const { sending } = useLive();
  if (sending === undefined || !sending.isAccepted || sending.isGuestReceiver || isOnTelevision()) {
    return undefined;
  }
  return sending.receiverDeviceId;
}

/**
 * Name this screen (D773 §4, R22), on every signed-in page: asked once, as this device's cast is taken
 * by a screen of the person's own whose name they never chose (screen-naming.ts). Only which screen
 * took the cast is in the script every page loads first; whether to ask it, the dialog and the
 * casting words are in a chunk of their own (name-this-screen.tsx), loaded once a cast is taken.
 * Nothing is in its place while that code loads.
 */
export function NameThisScreen(): JSX.Element | null {
  const deviceId = useScreenTakingTheCast();
  return deviceId === undefined ? null : (
    <ScreenCodeCatch resetKey="name-this-screen">
      <Suspense fallback={null}>
        <LoadedNameThisScreenOf key={deviceId} deviceId={deviceId} />
      </Suspense>
    </ScreenCodeCatch>
  );
}

/**
 * Test-only: gives Name this screen a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetNameThisScreenForTests(): void {
  nameThisScreenOf = preloadableScreen("name-this-screen", loadNameThisScreenOf);
  LoadedNameThisScreenOf = nameThisScreenOf.component;
}
resetOnEachTestMount(resetNameThisScreenForTests);
