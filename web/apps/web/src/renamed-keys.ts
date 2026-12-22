// SPDX-License-Identifier: MPL-2.0

/**
 * The browser storage keys D783 renamed, moved once from their old names (D783 §5, naming.md §6): at
 * a start, before any key is read or an older release's are cleared (client-keys.ts), a key found
 * under its old name and not yet under its new one is kept under the new, and the old is removed; a
 * field D783 renamed inside a kept value is written under its new name.
 * The steps of a tab on a loader's origin, kept before the move, are not moved there: they say only
 * what that tab did before it.
 *
 * Removed after one release (D783 §5): its keys are those of the release before D783's renames.
 */

import { storageThatNeverThrows, type StringStorage } from "./browser-storage.ts";

/**
 * Each renamed key: its old name, its new, and how a stored value is written under the new, where its
 * form changed too (a boolean is "1" or absent, naming.md §4).
 */
interface RenamedKey {
  readonly from: string;
  readonly to: string;
  /** The value kept under the new name, undefined for none; absent, the value as it was. */
  readonly convert?: (stored: string) => string | undefined;
}

/** A boolean kept as "true" before, as "1" now, and nothing for any other value. */
function trueAsOne(stored: string): string | undefined {
  return stored === "true" ? "1" : undefined;
}

/** The keys D783 renamed (the naming audit's A1, A2, A5, K1–K4). */
export const renamedKeys: readonly RenamedKey[] = [
  { from: "orpheum.limitedKbps", to: "orpheum.dataCap.limitedNetworkCapKbps" },
  { from: "orpheum.networkLimited", to: "orpheum.dataCap.isNetworkLimited" },
  { from: "orpheum.debug.toolsShown", to: "orpheum.debug.isToolsShown" },
  { from: "orpheum.debug.castLogTicked", to: "orpheum.debug.isCastLogTicked" },
  { from: "orpheum.debug.startOnFilmsPicture", to: "orpheum.debug.shouldStartOnFilmsPicture" },
  {
    from: "orpheum.settings.advancedShown",
    to: "orpheum.settings.isAdvancedShown",
    convert: trueAsOne,
  },
  { from: "orpheum.localNetwork.noteDismissed", to: "orpheum.localNetwork.isNoteDismissed" },
  { from: "orpheum.plainHttp.noteDismissed", to: "orpheum.plainHttp.isNoteDismissed" },
  { from: "orpheum.cardMenu.hintCounted", to: "orpheum.cardMenu.isHintCounted" },
  { from: "orpheum.main.reloadedForPart", to: "orpheum.main.wasReloadedForPart" },
  { from: "orpheum.main.reloadedForRole", to: "orpheum.main.wasReloadedForRole" },
  { from: "orpheum.postersARow", to: "orpheum.magnification.postersARow" },
  { from: "orpheum.controller.ok", to: "orpheum.controller.okButton" },
  { from: "orpheum.reloadedFrom", to: "orpheum.main.reloadedFrom" },
  { from: "orpheum.transport", to: "orpheum.transport.wanted" },
  { from: "orpheum.session", to: "orpheum.session.signInToken" },
  { from: "orpheum.deviceId", to: "orpheum.session.deviceId" },
  { from: "orpheum.deviceProof", to: "orpheum.session.deviceProof" },
  { from: "orpheum.locator", to: "orpheum.session.locator" },
  { from: "orpheum.kind", to: "orpheum.session.kind" },
  { from: "orpheum-steps", to: "orpheum.sdk.steps" },
];

/**
 * Each key kept under its name whose stored value names a field D783 renamed: how the value is written
 * with the field's new name, undefined to leave it as it is.
 */
interface RewrittenKey {
  readonly key: string;
  readonly rewrite: (stored: string) => string | undefined;
}

/**
 * A household's lastUsedAt, an instant in milliseconds since the epoch, kept as lastUsedAtMs as well:
 * the older name stays for one release, so a discovery rolled back to a loader before D783 still
 * reads the list (loader-households.ts keep).
 */
function householdsWithLastUsedAtMs(stored: string): string | undefined {
  let kept: unknown;
  try {
    kept = JSON.parse(stored);
  } catch {
    return undefined;
  }
  if (!Array.isArray(kept)) {
    return undefined;
  }
  const rewritten: unknown[] = kept.map((entry: unknown) => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      !("lastUsedAt" in entry) ||
      "lastUsedAtMs" in entry
    ) {
      return entry;
    }
    return { ...entry, lastUsedAtMs: entry.lastUsedAt };
  });
  return JSON.stringify(rewritten);
}

/** The keys whose values name a field D783 renamed (naming.md §3). */
const rewrittenKeys: readonly RewrittenKey[] = [
  { key: "orpheum.loader.households", rewrite: householdsWithLastUsedAtMs },
];

/**
 * Moves the renamed keys the loader's page finds at the loader's own origin, and none at a client's:
 * there the client the loader runs is its core's release, which may be one before D783's renames, and
 * such a client clears every key it does not know, the moved ones among them, at each start. The
 * client's own start moves them there (client-keys.ts removeLeftOverKeys).
 */
export function moveRenamedKeysAtLoaderOrigin(
  at: { readonly origin: string; readonly loaderOrigin: string | undefined },
  storage: Storage | undefined,
): void {
  if (at.loaderOrigin !== undefined && at.origin === at.loaderOrigin) {
    moveRenamedKeys([storage]);
  }
}

/** Moves each renamed key found under its old name in each storage to its new, once (D783 §5). */
export function moveRenamedKeys(storages: readonly (Storage | undefined)[]): void {
  for (const refusable of storages) {
    if (refusable !== undefined) {
      moveIn(storageThatNeverThrows(refusable));
    }
  }
}

/** Moves each renamed key found under its old name in storage to its new. */
function moveIn(storage: StringStorage): void {
  for (const { from, to, convert } of renamedKeys) {
    const stored = storage.getItem(from);
    if (stored === null) {
      continue;
    }
    const moved = convert === undefined ? stored : convert(stored);
    if (storage.getItem(to) === null && moved !== undefined) {
      storage.setItem(to, moved);
    }
    storage.removeItem(from);
  }
  for (const { key, rewrite } of rewrittenKeys) {
    const stored = storage.getItem(key);
    const rewritten = stored === null ? undefined : rewrite(stored);
    if (rewritten !== undefined && rewritten !== stored) {
      storage.setItem(key, rewritten);
    }
  }
}
