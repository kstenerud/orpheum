// SPDX-License-Identifier: MPL-2.0

/**
 * The keys the client keeps in the browser's storage, as one list (the owner, 2026-10-17: "clear
 * anything attributed to it that it doesn't recognize"): at its start the client removes every
 * other key under Orpheum's prefix, which an older release left. A key is named here, or it is
 * cleared at the next start; client-keys.test.ts fails for a key the source of any app or package names
 * that this does not.
 */

import { removeUnownedKeys } from "./browser-storage.ts";
import { moveRenamedKeys } from "./renamed-keys.ts";

/** The keys the client keeps by name. */
const clientKeys = new Set([
  // The session on the core's own origin (session.ts, its prefix "orpheum.session.").
  "orpheum.session.signInToken",
  "orpheum.session.deviceId",
  "orpheum.session.deviceProof",
  "orpheum.session.locator",
  // Whose the session is, and whether its person is an admin, for a reload's first frame (D476).
  "orpheum.session.kind",
  // Watch Together (together-storage.ts): a tab's hosting and a viewer's membership.
  "orpheum.together.host",
  "orpheum.together.viewer",
  // The credential and session a tab was last handed for each of its casts (the owner, 2026-12-03).
  "orpheum.together.casts",
  // The film this browser played, the bar's (device-film.ts, D787 §1–§2).
  "orpheum.film.thisDevice",
  // That the session a guest by link alone was in ended in this tab, for its page loaded again, and
  // the site its join named, where the guest goes on (D781).
  "orpheum.together.endedHere",
  // The membership, link and locator a guest by link alone's place moved away from, noted with its
  // end, for Take back (D867 §12, D871 §3).
  "orpheum.together.movedAwayCredential",
  "orpheum.together.movedAwayLink",
  "orpheum.together.movedAwayLocator",
  // The membership a signed-in person's place was held by on this device before it moved away, bound
  // again when it moves back (D871 §2).
  "orpheum.together.heldHere",
  // That this browser shows no talking face over the film (talking-face-choice.ts, D798).
  "orpheum.together.isTalkingFaceHidden",
  // A guest by link's sound range and dialogue boost (together-sound.ts, D598 §2).
  "orpheum.together.sound",
  // A device being activated by a code (pairing.ts).
  "orpheum.pairing",
  // The page's log entries waiting for the core to take them, shared by the browser's pages
  // (@orpheum/sdk/log-archive, D901 §3).
  "orpheum.log.entriesWaiting",
  // The tab's path choice (transport-wanted.ts).
  "orpheum.transport.wanted",
  // The tab's one mark of a reload for a version, the build it reloaded from and why
  // (reload-mark.ts, D675 §9), and why the page before reloaded, for the page that follows to tell
  // the core's log (reload-note.ts).
  "orpheum.main.reloadedFrom",
  "orpheum.screenCode.reloadNote",
  // That the tab reloaded once for its part's code that did not load (part-load.ts).
  "orpheum.main.wasReloadedForPart",
  // That the tab reloaded once for its loader's role's code that did not load (part-load.ts).
  "orpheum.main.wasReloadedForRole",
  // A debugging aid that starts each film on its own picture, with no preload (watching.ts).
  "orpheum.debug.shouldStartOnFilmsPicture",
  // The tab's debug cap on its download rate (link-debug.ts, D380).
  "orpheum.debug.linkCapKbps",
  // Whether a Chromecast cast to shows its log on the TV, a debug tool (debug-tools.tsx).
  "orpheum.debug.isCastLogTicked",
  // Whether an admin shows debug tools in this browser, in the Debug drawer (debug-tools.tsx, R72).
  "orpheum.debug.isToolsShown",
  // The realm a person asked the page to remember (discovery-start.ts).
  "orpheum.discovery.realm",
  // Which face button of a game controller is OK on this browser (controller-choice.ts).
  "orpheum.controller.okButton",
  // Whether Advanced settings opens without its warning, the person having unticked "Ask me each
  // time": "1" or absent, absent asking (settings-advanced.tsx, D836).
  "orpheum.settings.isAdvancedWarningSkipped",
  // How many posters cross this device's screen in a row (magnification.ts, the owner, 2026-12-13).
  "orpheum.magnification.postersARow",
  // How far in from each edge this television's screen shows its picture, as JSON
  // (display-calibration.ts, D814).
  "orpheum.display.margins",
  // This television's page's height while it was last full screen, the screen's whole height
  // (display-calibration.ts, D814).
  "orpheum.display.fullScreenHeight",
  // This browser's copy of this device's quality for limited networks (data-cap.ts, D850 §1).
  "orpheum.dataCap.limitedNetworkCapKbps",
  // The person's word on whether this device's network is limited, where the core cannot remember
  // it by its address (data-cap.ts, D769 §4).
  "orpheum.dataCap.isNetworkLimited",
  // That the tab receives a cast, for its page loaded again (cast-receiving-mark.ts).
  "orpheum.cast.receiving",
  // What this device has shown of its picture buffer, its most held and its refusals, from which
  // the player works out its limit (the player's picture-evidence.ts, D651).
  "orpheum.pictureBufferEvidence",
  // The picture buffer's limit a device learnt before D651, never read again: the player removes
  // it at its next read, a cast receiver too, which clears no keys of its own.
  "orpheum.pictureBufferLimit",
  // The latency of this device's sound through Web Audio, as last measured (sound-latency.ts).
  "orpheum.sound.latencyMs",
  // What this device's last starts needed, a viewer's start asking ahead by it (start-needed.ts, D631).
  "orpheum.start.neededMs",
  // What this device's last seeks needed, a viewer's start waiting ahead no longer (start-needed.ts, D802).
  "orpheum.start.seekNeededMs",
  // The film's volume on this device, which every film plays at (film-volume.ts).
  "orpheum.sound.filmVolume",
  // The Voices ↔ Film balance on this device, which every voice plays at (voices-balance.ts, D768).
  "orpheum.sound.voicesBalance",
  // Which of Home's rows this device last showed, by kind alone (home-rows-shown.ts).
  "orpheum.home.rowsShown",
  // How many tabs showed a card's "Hold OK for more", or that a long press was used, and that this
  // tab's showing was counted (card-menu-hint.ts, D597 §4).
  "orpheum.cardMenu.hint",
  "orpheum.cardMenu.isHintCounted",
  // That the note on the browser's local-network prompt was dismissed (local-network-note.ts).
  "orpheum.localNetwork.isNoteDismissed",
  // That the note on what a page over plain http cannot do was dismissed (plain-http-note.ts).
  "orpheum.plainHttp.isNoteDismissed",
  // Until when, and for which fix, the admin snoozed the security update's banner (update.tsx
  // snoozedKey).
  "orpheum.securityUpdate.snoozed",
  // Until when, and for which version, the admin snoozed the banner of a withdrawn release (update.tsx
  // withdrawnSnoozedKey).
  "orpheum.update.withdrawnSnoozed",
  // The steps the tab took from finding its core to running its client (the SDK's steps.ts).
  "orpheum.sdk.steps",
]);

/**
 * The prefixes of keys others keep on the client's origin: under a discovery's loader, the session
 * it keeps for the core, by the core's id (session.ts corePrefix), and its own (D308).
 */
const kept = ["orpheum.core.", "orpheum.loader."];

/** Whether the client, or the loader running it, keeps key. */
export function isClientKey(key: string): boolean {
  return clientKeys.has(key) || kept.some((prefix) => key.startsWith(prefix));
}

/**
 * Removes every key under Orpheum's prefix that no part of this release keeps, from each storage,
 * once each key D783 renamed is moved to its new name (renamed-keys.ts), so none is lost.
 */
export function removeLeftOverKeys(storages: readonly (Storage | undefined)[]): void {
  moveRenamedKeys(storages);
  for (const storage of storages) {
    removeUnownedKeys(storage, isClientKey);
  }
}
