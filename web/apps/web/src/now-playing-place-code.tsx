// SPDX-License-Identifier: MPL-2.0

import { Suspense, type ComponentProps, type JSX } from "react";

import type { NowPlayingPlace as NowPlayingPlaceComponent } from "./now-playing.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { preloadableScreen, ScreenCodeCatch, type ScreenOf } from "./screen-load.tsx";

const loadPlace = async (): Promise<{ default: typeof NowPlayingPlaceComponent }> => ({
  default: (await import("./now-playing.tsx")).NowPlayingPlace,
});

/**
 * The bar's place (now-playing.tsx), the idle bar, its chips, their words and the bar's look with it,
 * in a chunk of its own, as the playing bar's are (now-playing-code.tsx): drawn on every page, they
 * weighed 4 kB gzipped and more in the script every page loads first, over its ceiling
 * (home-imports.test.ts), and the bar stands at the window's foot, so coming a moment after the page
 * moves nothing on it. `let`, not `const`, for resetPlaceForTests, as later-screens.tsx's are.
 */
let place = preloadableScreen("now-playing-place", loadPlace);
let Place: ScreenOf<typeof NowPlayingPlaceComponent> = place.component;

/**
 * The bar of what plays on every page (now-playing.tsx), once its code has come. Until then an
 * empty, hidden mark, as a screen's Loading… is marked (screen-load.tsx), so a test that takes the
 * page's markup waits for the bar's code, not for a quiet spell a cold load outlasted (flakes.md F20).
 */
export function NowPlayingPlace(
  props: ComponentProps<typeof NowPlayingPlaceComponent>,
): JSX.Element {
  return (
    <ScreenCodeCatch resetKey="now-playing-place">
      <Suspense fallback={<span data-screen-loading="" hidden />}>
        <Place {...props} />
      </Suspense>
    </ScreenCodeCatch>
  );
}

/**
 * Test-only: gives the bar's place a fresh, unloaded wrapper, as resetLazyScreensForTests does the
 * screens (later-screens.tsx). Never called by runtime code.
 */
function resetPlaceForTests(): void {
  place = preloadableScreen("now-playing-place", loadPlace);
  Place = place.component;
}
resetOnEachTestMount(resetPlaceForTests);
