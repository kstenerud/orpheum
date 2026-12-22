// SPDX-License-Identifier: MPL-2.0

/**
 * The one mark a tab keeps of the page reloading itself for a version, whatever the cause (D675 §9):
 * the core serving a newer client than the page's own (app-update.ts), a screen's code no longer
 * served (newer-client.ts), a hello refused for its version on either socket, or D586's message
 * answering that the page is too old. Three marks did this, one per cause, each blind to the others.
 * The mark names the build the page reloaded from and each reason it reloaded from that build for:
 * a page of that build is the reload come back unmended, and does not reload for the same reason
 * again; a page of another build, the reload having brought it, starts the mark afresh. So a page
 * reloads at most once per reason in a tab, and causes cannot take turns reloading it for ever. A
 * page with no build of the core's own to reload into (a development page, or a discovery's page,
 * whose reload brings the discovery's client again) never reloads, nor does one in a tab that keeps
 * nothing, a private window, where a reload would find no mark and reload for ever.
 */

import type { StringStorage } from "./browser-storage.ts";
import { leaveReloadNote } from "./reload-note.ts";

/**
 * Why a page reloads for a version: a refused hello, D586's answer, a screen's code, or a client
 * served, which names the script served ("clientServed index-B.js"), as a page reloads again for
 * each newer one.
 */
export type ReloadReason =
  "refusedHello" | "refusedCompat" | "screenCode" | `clientServed ${string}`;

/** The tab's key for the one mark. */
const reloadedFromKey = "orpheum.main.reloadedFrom";

/** The mark: the build the page reloaded from, and why, each time. */
interface ReloadMark {
  readonly from: string;
  readonly reasons: readonly string[];
}

/** The mark storage keeps, if it keeps one it can read. */
function markIn(storage: StringStorage): ReloadMark | undefined {
  const text = storage.getItem(reloadedFromKey);
  if (text === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) {
      return undefined;
    }
    const from: unknown = Reflect.get(parsed, "from");
    const reasons: unknown = Reflect.get(parsed, "reasons");
    return typeof from === "string" && Array.isArray(reasons)
      ? { from, reasons: reasons.filter((each): each is string => typeof each === "string") }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Whether storage keeps what is set in it: a private window's may not. */
function keeps(storage: StringStorage): boolean {
  if (storage.getItem(reloadedFromKey) !== null) {
    return true;
  }
  storage.setItem(reloadedFromKey, "{}");
  const isKept = storage.getItem(reloadedFromKey) !== null;
  storage.removeItem(reloadedFromKey);
  return isKept;
}

/**
 * Whether a page of build, the core's own client's script ("index-DCLi77_b.js"; undefined for a
 * page with none to reload into), may reload for reason in the tab storage is.
 */
export function mayReloadFrom(
  storage: StringStorage,
  build: string | undefined,
  reason: ReloadReason,
): build is string {
  if (build === undefined) {
    return false;
  }
  const mark = markIn(storage);
  if (mark?.from === build && mark.reasons.includes(reason)) {
    return false;
  }
  return keeps(storage);
}

/**
 * Marks that a page of build reloads for reason, leaving note for the page that follows to tell the
 * core's log (reload-note.ts).
 */
export function markReload(
  storage: StringStorage,
  reload: { readonly build: string; readonly reason: ReloadReason; readonly note: string },
): void {
  const mark = markIn(storage);
  const earlier = mark?.from === reload.build ? mark.reasons : [];
  const marked: ReloadMark = { from: reload.build, reasons: [...earlier, reload.reason] };
  storage.setItem(reloadedFromKey, JSON.stringify(marked));
  leaveReloadNote(storage, reload.note);
}

/**
 * Forgets that the page reloaded for reason: the core has welcomed a hello (refusedHello), or
 * answered D586's message without refusing the page (refusedCompat), so the version that reason
 * reloaded for agrees, and a later update may reload the page for it again.
 */
export function forgetReloadFor(
  storage: StringStorage,
  reason: "refusedHello" | "refusedCompat",
): void {
  const mark = markIn(storage);
  if (mark?.reasons.includes(reason) !== true) {
    return;
  }
  const reasons = mark.reasons.filter((each) => each !== reason);
  if (reasons.length === 0) {
    storage.removeItem(reloadedFromKey);
    return;
  }
  storage.setItem(reloadedFromKey, JSON.stringify({ from: mark.from, reasons }));
}
