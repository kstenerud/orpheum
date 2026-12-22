// SPDX-License-Identifier: MPL-2.0

/**
 * The one place the tab forgets what it holds of the signed-in account, as the session changes:
 * signed out, or signed in anew, so no one's page draws what an earlier session read (D478). A
 * second account signed in in the same tab saw the first's titles, resume places and lists while
 * its own reads were under way, as three of the tab's memories were forgotten by nothing (the
 * page-state research, 2026-12-07, defect 2).
 *
 * What the tab keeps beyond a module's load (the worker's kept images, the credentials of its
 * casts, the film this device played) is named here, as nothing may have loaded the module that wrote it. What a module keeps in
 * memory it gives here as it loads (forgottenWithTheSession): a module not loaded holds nothing to
 * forget. remembered.ts's rememberedInTheSession gives every tab's memory of a kind of page so.
 */

import { tabStorage } from "./browser-storage.ts";
import { emptyDeviceFilm } from "./device-film.ts";
import { forgetKeptImages } from "./kept-images.ts";
import { forgetCastMemberships } from "./together-storage.ts";

/** What each module loaded so far forgets of the session, given as it loaded. */
const forgetters = new Set<() => void>();

/** Has forget run each time the session changes, for a module keeping an account's data in memory. */
export function forgottenWithTheSession(forget: () => void): void {
  forgetters.add(forget);
}

/**
 * Forgets everything the tab holds of the session: what every loaded module gave, the images its
 * worker kept (D485), the credentials it keeps for its casts, which go with the sign-in (the
 * owner, 2026-12-03), and the bar's film, another account's bar starting empty (D787 §2).
 */
export function forgetTheSession(): void {
  for (const forget of forgetters) {
    forget();
  }
  void forgetKeptImages();
  forgetCastMemberships(tabStorage());
  emptyDeviceFilm();
}
