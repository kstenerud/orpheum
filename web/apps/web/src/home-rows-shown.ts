// SPDX-License-Identifier: MPL-2.0

/**
 * Which of Home's rows each account last showed on this device, by their kinds alone, never what was
 * in them, so the next visit draws those rows' headings with waiting posters from its first frame
 * until GET /home answers: every row arrived at once after the read, on an empty page (the owner,
 * 2026-11-28). A device that remembers nothing draws as it did.
 *
 * Kept per account, as a library's shape is an account's, never the device's (the owner, 2026-12-07,
 * on the page-state research): another account's Home drew the first's rows. Until the shell's read
 * of who is signed in answers, as on a reload, Home draws the rows of the account that last drew it
 * here, which is the one signed in unless a sign-in since says otherwise, and a sign-in hands who it
 * is at once (Session.handedUser).
 */

import { useEffect, useMemo } from "react";

import { browserStorage } from "./browser-storage.ts";
import type { Resource } from "./resource.ts";
import type { HomeRows } from "./continue-watching.tsx";
import { useMe } from "./signed-in-me.ts";

/** The key this device keeps the kinds under (client-keys.ts). */
export const homeRowsShownKey = "orpheum.home.rowsShown";

/** A row of Home's, in Home's order: Continue Watching, Next Up, the newest films, the newest series. */
export type HomeRowKind = "continueWatching" | "nextUp" | "film" | "series";

/** Home's rows in their order. */
const homeRowOrder: readonly HomeRowKind[] = ["continueWatching", "nextUp", "film", "series"];

/** What the key holds: the account that last drew Home here, and the rows each account drew. */
interface KeptRows {
  readonly last?: number;
  readonly byAccount: Readonly<Record<string, readonly HomeRowKind[]>>;
}

/** The rows an answer of Home's draws: each that has something in it, in Home's order. */
export function rowsShownIn(home: HomeRows): HomeRowKind[] {
  const counts: Readonly<Record<HomeRowKind, number>> = {
    continueWatching: home.continueWatching?.length ?? 0,
    nextUp: home.nextUp?.length ?? 0,
    film: home.newestFilms?.length ?? 0,
    series: home.newestSeries?.length ?? 0,
  };
  return homeRowOrder.filter((kind) => counts[kind] > 0);
}

/** The kinds of rows in value, in Home's order: none where it is no list. */
function kindsIn(value: unknown): HomeRowKind[] {
  return Array.isArray(value) ? homeRowOrder.filter((kind) => value.includes(kind)) : [];
}

/** What the device keeps: nothing where it keeps nothing it can read, an older release's list too. */
function keptRows(): KeptRows {
  let parsed: unknown;
  try {
    parsed = JSON.parse(browserStorage().getItem(homeRowsShownKey) ?? "null");
  } catch {
    return { byAccount: {} };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { byAccount: {} };
  }
  const last: unknown = Reflect.get(parsed, "last");
  const byAccount: unknown = Reflect.get(parsed, "byAccount");
  const rows: Record<string, HomeRowKind[]> = {};
  if (typeof byAccount === "object" && byAccount !== null) {
    for (const [account, kinds] of Object.entries(byAccount)) {
      rows[account] = kindsIn(kinds);
    }
  }
  return typeof last === "number" ? { last, byAccount: rows } : { byAccount: rows };
}

/**
 * The rows account last showed on this device, in Home's order; with account not known yet, those
 * of the account that last drew Home here. None where it keeps nothing it can read.
 */
export function rememberedRowsShown(account: number | undefined): readonly HomeRowKind[] {
  const kept = keptRows();
  const whose = account ?? kept.last;
  return whose === undefined ? [] : (kept.byAccount[String(whose)] ?? []);
}

/** Keeps rows as the ones account last showed, and account as the last to draw Home here. */
function keepRowsShown(account: number, rows: readonly HomeRowKind[]): void {
  const kept = keptRows();
  const next: KeptRows = { last: account, byAccount: { ...kept.byAccount, [account]: rows } };
  browserStorage().setItem(homeRowsShownKey, JSON.stringify(next));
}

/**
 * The rows the signed-in account showed when Home last drew, and the rows each answer of home draws
 * kept for its next visit, once the shell has read who it is.
 */
export function useRememberedRowsShown(home: Resource<HomeRows>): readonly HomeRowKind[] {
  const { me } = useMe(false);
  const account = me.state === "loaded" ? me.value.id : undefined;
  const remembered = useMemo(() => rememberedRowsShown(account), [account]);
  useEffect(() => {
    if (home.state === "loaded" && account !== undefined) {
      keepRowsShown(account, rowsShownIn(home.value));
    }
  }, [home, account]);
  return remembered;
}
