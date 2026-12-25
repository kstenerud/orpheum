// SPDX-License-Identifier: MPL-2.0

/**
 * Each thing that needs an admin in words, with the exact place it is fixed at (D538 §12): Overview's
 * lines and each page's Needs you say it so, never a path nor a server's raw text (K15).
 */

import type { TFunction } from "i18next";

import type { AttentionItem } from "./attention-pages.ts";
import { dateTimeText } from "./date-time-text.ts";
import { systemCheckSlug, type Route } from "./router.ts";
import { settingLabel } from "./setting-values.ts";

/** One item's line: its words, and the exact place it is fixed at. */
export interface AttentionLine {
  readonly text: string;
  readonly to: Route;
}

/** The values an item's words name, each from the item; what it does not give, empty. */
type Values = Readonly<Record<string, string | number>>;

/**
 * Where a kind's items are fixed (the plan's §7, 6b): a library's own page, Activity at its failed
 * jobs or at its whole, This machine at the machine named (the plan's answer 6.3), or a page.
 */
type Place =
  | "library"
  | "identify"
  | "failed-jobs"
  | "activity"
  | "machine"
  | "diagnostics"
  | "failed-files"
  | "settings"
  | "update"
  | "network";

/** How a kind's line is made: where it leads, whether its words count, and any values of its own. */
interface KindLine {
  readonly place: Place;
  /** Whether its words say the item's count, with the catalogue's own words for one. */
  readonly isCounted?: true;
  /** Values its words name that the item's own fields do not say as they are. */
  readonly values?: (t: TFunction, item: AttentionItem) => Values;
  /** The catalogue's words for an item of the kind that says less, by their key's ending. */
  readonly ending?: (item: AttentionItem) => string;
  /** Where an item of the kind leads, more exactly than its place's page. */
  readonly to?: (item: AttentionItem) => Route;
}

/** Every kind the server sends (D538 §12), by the kind: the type checks that none is missing. */
const kindLines: Readonly<Record<AttentionItem["kind"], KindLine>> = {
  folderOffline: { place: "library" },
  diskOffline: { place: "library" },
  folderWaiting: { place: "library", isCounted: true },
  unread: { place: "library", isCounted: true },
  rescanGaveUp: { place: "library" },
  needsMatch: { place: "identify", isCounted: true },
  seriesReadWrongly: { place: "identify", isCounted: true },
  filmsWithoutSound: { place: "identify", isCounted: true },
  // Its check and what to do, never its detail, which may hold a path (K15, D831 §5); leading to
  // the check itself.
  finding: {
    place: "diagnostics",
    values: (_t, item) => ({
      check: item.finding?.check ?? "",
      action: item.finding?.action ?? "",
    }),
    ending: (item) => (item.finding?.action === undefined ? "Unsaid" : ""),
    to: (item) =>
      item.finding === undefined
        ? { screen: "diagnostics", page: "checks" }
        : { screen: "diagnostics", page: "checks", check: systemCheckSlug(item.finding.check) },
  },
  workFailing: {
    place: "failed-jobs",
    isCounted: true,
    values: (_t, item) => ({ hours: item.windowHours ?? 0 }),
  },
  // Its name, never its reason, which is the server's raw text (K15); Activity says it.
  destinationDown: {
    place: "activity",
    values: (_t, item) => ({ name: item.destination?.name ?? "" }),
  },
  diskFull: { place: "machine", values: (t, item) => ({ room: diskRoomText(t, item) }) },
  certificateMissing: { place: "network" },
  unknownFailures: {
    place: "diagnostics",
    isCounted: true,
    to: () => ({ screen: "diagnostics", page: "unexplained-failures" }),
  },
  failedFiles: { place: "failed-files", isCounted: true },
  problemReportNew: {
    place: "diagnostics",
    isCounted: true,
    to: () => ({ screen: "diagnostics", page: "problem-reports" }),
  },
  machineLocked: { place: "machine" },
  machineOutdated: { place: "machine" },
  machineSilent: { place: "machine" },
  // How many runs wait on a disk that does not answer, never their paths (K15).
  workStuck: { place: "machine", isCounted: true },
  tooSlowToConvert: { place: "machine" },
  wrongLinks: { place: "network", isCounted: true },
  keyRefused: { place: "settings" },
  keyMissing: { place: "settings" },
  secretNeedsReentry: {
    place: "settings",
    values: (t, item) => ({ name: settingLabel(t, "secretLabels", item.name ?? "") }),
  },
  updateAvailable: { place: "update" },
  updateWaitsOnDiscovery: { place: "update" },
  securityFix: { place: "update" },
  releaseWithdrawn: { place: "update" },
  updateCheckFailed: { place: "update" },
  composePinned: { place: "update" },
  composeNewer: { place: "update" },
  // At Updates and backups' Backups part (K11); a failed copy never says why, which may hold a path
  // (K15).
  backupOld: { place: "update", to: () => ({ screen: "update", part: "backups" }) },
  backupCopyFailed: { place: "update", to: () => ({ screen: "update", part: "backups" }) },
  stoodAside: { place: "network" },
  copyRefused: { place: "network" },
  rekeyEquivocated: { place: "network" },
  addressesExpired: { place: "network" },
  removed: { place: "network" },
  deadEnds: { place: "network", isCounted: true },
  protocolEnding: { place: "network" },
  homePortExposed: { place: "network" },
  scansLimited: { place: "library" },
  scansUnmatched: { place: "library" },
  traktNotAnswering: { place: "settings" },
  traktAppRefused: { place: "settings" },
  traktClockApart: {
    place: "settings",
    values: (_t, item) => ({ minutes: Math.round((item.count ?? 0) / 60) }),
  },
};

/** The places that are a page and no more, by the page's screen. */
const pagePlaces = {
  identify: "identify",
  activity: "jobs",
  diagnostics: "diagnostics",
  "failed-files": "failed-files",
  update: "update",
  network: "network",
} as const;

/**
 * The exact place an item is fixed at: a library's own page for a library's; Settings for
 * a key's, at the key where the item names it (D836); the failed jobs for jobs failing; This machine
 * at the machine an item names.
 */
function placeOf(place: Place, item: AttentionItem): Route {
  if (place === "settings") {
    return item.kind === "secretNeedsReentry" && item.name !== undefined
      ? { screen: "settings", setting: item.name }
      : { screen: "settings" };
  }
  if (place === "failed-jobs") {
    return { screen: "jobs", isFailedOnly: true };
  }
  if (place === "machine") {
    return item.nodeName === undefined || item.nodeName === ""
      ? { screen: "system" }
      : { screen: "system", node: item.nodeName };
  }
  if (place !== "library") {
    return { screen: pagePlaces[place] };
  }
  return item.libraryId === undefined
    ? { screen: "libraries" }
    : { screen: "library", libraryId: item.libraryId };
}

/**
 * A folder by its own name, the last part of its path, never the path itself (K15): "films" of
 * "/media/films".
 */
function folderName(path: string | undefined): string {
  return (path ?? "").split(/[\\/]/u).findLast((part) => part !== "") ?? "";
}

/** What an item's words can name, from its own fields; never a path nor raw text (K15). */
function valuesOf(item: AttentionItem, language: string): Values {
  return {
    libraryName: item.libraryName ?? "",
    folder: folderName(item.rootPath),
    nodeName: item.nodeName ?? "",
    name: item.name ?? "",
    version: item.version ?? "",
    until: item.until ?? "",
    since: item.problemBeganAtMs === undefined ? "" : dateTimeText(item.problemBeganAtMs, language),
  };
}

/** Whether the server's kind is one this app knows. */
function isKnown(kind: string): kind is AttentionItem["kind"] {
  return Object.hasOwn(kindLines, kind);
}

/**
 * An item's line, its words and where it is fixed; undefined for a kind this app does not know,
 * which a later server may send, and which is skipped (D432 §2).
 */
export function attentionLine(
  t: TFunction,
  item: AttentionItem,
  language: string,
): AttentionLine | undefined {
  if (!isKnown(item.kind)) {
    return undefined;
  }
  const kind = kindLines[item.kind];
  const values = { ...valuesOf(item, language), ...kind.values?.(t, item) };
  const key = `attention.${item.kind}${kind.ending?.(item) ?? ""}`;
  const to = kind.to === undefined ? placeOf(kind.place, item) : kind.to(item);
  const count = item.count ?? 0;
  if (kind.isCounted !== true) {
    return { text: t(key, values), to };
  }
  const text = count === 1 ? t(`${key}One`, values) : t(key, { ...values, count });
  return { text, to };
}

/** GiB in bytes, and a size in it to a tenth. */
const gibibyte = 2 ** 30;
function inGiB(bytes: number): number {
  return Math.round((bytes / gibibyte) * 10) / 10;
}

/**
 * Why a machine's disk has no room (D543), as its last status said: below the floor of free space it
 * keeps, or past its limit, or not said.
 */
function diskRoomText(t: TFunction, item: AttentionItem): string {
  const prepared = item.prepared;
  if (prepared === undefined) {
    return t("attention.diskFullUnsaid");
  }
  if (prepared.diskAvailableBytes < prepared.diskMinFreeBytes) {
    return t("attention.diskFullFloor", {
      free: inGiB(prepared.diskAvailableBytes),
      floor: inGiB(prepared.diskMinFreeBytes),
    });
  }
  return t("attention.diskFullPercent", {
    percent: prepared.diskUsedPercent,
    limit: prepared.diskUsedLimitPercent,
  });
}
