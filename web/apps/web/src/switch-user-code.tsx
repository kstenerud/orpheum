// SPDX-License-Identifier: MPL-2.0

import { resetOnEachTestMount } from "./screen-code-load.ts";
import { lazyScreen, type LazyScreenOf } from "./screen-load.tsx";
import type { SwitchUser as SwitchUserComponent } from "./switch-user.tsx";

const loadSwitchUser = async (): Promise<{ default: typeof SwitchUserComponent }> => ({
  default: (await import("./switch-user.tsx")).SwitchUser,
});

/**
 * Switch user or sign out (D725 §2), in a chunk of its own, loaded as its link is followed, as a later
 * screen's code is (later-screens.tsx). Kept apart from later-screens.tsx: the shell itself draws this
 * page, and later-screens.tsx's screens import the shell, so the shell importing that would be a circle.
 *
 * `let`, not `const`, for resetSwitchUserForTests, as later-screens.tsx's are.
 */
export let SwitchUser: LazyScreenOf<typeof SwitchUserComponent> = lazyScreen(
  "switch-user",
  loadSwitchUser,
);

/**
 * Test-only: gives the page a fresh, unloaded wrapper, as resetLazyScreensForTests does the screens
 * (later-screens.tsx). Never called by runtime code.
 */
function resetSwitchUserForTests(): void {
  SwitchUser = lazyScreen("switch-user", loadSwitchUser);
}
resetOnEachTestMount(resetSwitchUserForTests);
