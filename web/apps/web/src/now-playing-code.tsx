// SPDX-License-Identifier: MPL-2.0

import type { NowPlaying as NowPlayingComponent } from "./now-playing-bar.tsx";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { preloadableScreen, type ScreenOf } from "./screen-load.tsx";

const loadNowPlaying = async (): Promise<{ default: typeof NowPlayingComponent }> => ({
  default: (await import("./now-playing-bar.tsx")).NowPlaying,
});

/**
 * The bar of what plays elsewhere and its session card (now-playing-bar.tsx), in a chunk of its own,
 * as the dialogs that start a cast and a session are (start-dialog-code.tsx): the session and remote
 * code it holds is no part of the script every page loads first, and is asked for only once a cast or
 * a session is on (now-playing.tsx). `let`, not `const`, for resetNowPlayingForTests, as
 * later-screens.tsx's are.
 */
let nowPlaying = preloadableScreen("now-playing-bar", loadNowPlaying);
export let NowPlaying: ScreenOf<typeof NowPlayingComponent> = nowPlaying.component;

/**
 * Test-only: gives the bar a fresh, unloaded wrapper, as resetLazyScreensForTests does the screens
 * (later-screens.tsx). Never called by runtime code.
 */
function resetNowPlayingForTests(): void {
  nowPlaying = preloadableScreen("now-playing-bar", loadNowPlaying);
  NowPlaying = nowPlaying.component;
}
resetOnEachTestMount(resetNowPlayingForTests);
