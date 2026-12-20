// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk/problem";
import { waitMs } from "@orpheum/sdk/wait-ms";

import { clientAssetsPrefix } from "./client-files.ts";
import { loaderOf } from "./loader-interface.ts";
import { reloadsForNewerClient } from "./newer-client.ts";
import { noteScreenCodeLoaded } from "./start-marks.ts";

// A screen's code loaded on its own (screen-load.tsx): asked again once, a slow or failed load told
// to the core's log, and what the page says when it did not come.

/**
 * How long a screen's code is waited for before it is asked again, once its first load failed: long
 * enough for a worker or a connection starting again, short enough that no one waits on a blank page.
 * A justified constant, not a setting. Chromium, as the HTML standard says, answers an import of a
 * module whose load failed with that failure (idiosyncrasies.md), so there the page that follows is
 * what recovers it.
 */
const screenRetryMs = 1000;

/** A screen's code that did not load, asked twice: the screen named, and why. */
export class ScreenCodeNotLoaded extends Error {
  readonly screen: string;
  readonly reason: string;

  constructor(screen: string, cause: unknown) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`the code of the ${screen} screen did not load, asked twice: ${reason}`, { cause });
    this.name = "ScreenCodeNotLoaded";
    this.screen = screen;
    this.reason = reason;
  }
}

/** Whether a service worker controls this page, and whether it runs under a discovery's loader. */
export interface PageWorker {
  readonly isUnderLoader: boolean;
  readonly isControlled: boolean;
}

/** This page's worker, as the browser says. */
export function pageWorkerOf(page: Window): PageWorker {
  const { navigator } = page;
  return {
    isUnderLoader: loaderOf(page) !== undefined,
    isControlled: "serviceWorker" in navigator && navigator.serviceWorker.controller !== null,
  };
}

/**
 * How long a screen's code may take to load before it tells the core's log where the time went:
 * far past any ordinary load, which answers from the browser's cache or one quick fetch, and far
 * short of a person wondering why "Loading…" stays up — let alone the owner's Chrome, staging,
 * which showed it for near a minute with nothing told the core's log at all (VQ137, 2026-10-29). A
 * justified constant, not a setting.
 */
const screenLoadSlowAfterMs = 3000;

/** One try to load a screen's code: how long it took, and what happened, "ok" or why it failed. */
interface LoadAttempt {
  readonly ms: number;
  readonly outcome: string;
}

/** Runs load() once, timed on nowMs, keeping its time and outcome in attempts either way. */
async function timedLoad<T>(
  load: () => Promise<T>,
  nowMs: () => number,
  attempts: LoadAttempt[],
): Promise<T> {
  const startedMs = nowMs();
  try {
    const result = await load();
    attempts.push({ ms: Math.round(nowMs() - startedMs), outcome: "ok" });
    return result;
  } catch (cause) {
    attempts.push({
      ms: Math.round(nowMs() - startedMs),
      outcome: cause instanceof Error ? cause.message : String(cause),
    });
    throw cause;
  }
}

/**
 * Whether entry has the numeric field named: PerformanceResourceTiming's workerStart and
 * transferSize, which a plain PerformanceEntry does not carry.
 */
function numberFieldOf(entry: PerformanceEntry, field: string): number | undefined {
  const value: unknown = Reflect.get(entry, field);
  return typeof value === "number" ? value : undefined;
}

/** entry's URL's path, where it has one it can be read as; undefined where it cannot be parsed. */
function pathnameOf(entry: PerformanceEntry): string | undefined {
  try {
    return new URL(entry.name).pathname;
  } catch {
    return undefined;
  }
}

/** Whether a worker intercepted entry's load at all (PerformanceResourceTiming's workerStart). */
function wasIntercepted(entry: PerformanceEntry): boolean {
  return (numberFieldOf(entry, "workerStart") ?? 0) > 0;
}

/** Whether entry is screen's chunk, loaded at sinceMs or after, that a worker intercepted. */
function isScreensChunk(entry: PerformanceEntry, screen: string, sinceMs: number): boolean {
  const prefix = `${clientAssetsPrefix}${screen}-`;
  return (
    entry.startTime >= sinceMs &&
    (pathnameOf(entry)?.includes(prefix) ?? false) &&
    wasIntercepted(entry)
  );
}

/**
 * How a loader's service worker answered screen's chunk, read from the browser's own record of its
 * load (PerformanceResourceTiming), the entry of it loaded at sinceMs or after: answered, and how
 * many bytes the browser counted over the network for it when it counted any; undefined where the
 * browser says nothing of it, or no worker intercepted its load at all. No bytes counted says
 * nothing of whether the worker answered from what it kept: Chromium counts none for any answer a
 * worker built, fetched over the page's path too (idiosyncrasies.md, Resource Timing in Chromium,
 * for a load a service worker answered with a `Response` it built). A best effort, never the
 * worker's own word, which would need a new message for it.
 */
export function workerAnswerOf(
  screen: string,
  sinceMs: number,
  entries: readonly PerformanceEntry[] = globalThis.performance.getEntriesByType("resource"),
): string | undefined {
  const latest = entries.filter((entry) => isScreensChunk(entry, screen, sinceMs)).at(-1);
  if (latest === undefined) {
    return undefined;
  }
  const transferSize = numberFieldOf(latest, "transferSize") ?? 0;
  return transferSize === 0
    ? "the service worker answered it"
    : `the service worker answered, ${String(transferSize)} bytes over the network`;
}

/** Each attempt's line for a report: its number from 1, how long it took, and what happened. */
function attemptLines(attempts: readonly LoadAttempt[]): string {
  return attempts
    .map(
      (attempt, index) =>
        `attempt ${String(index + 1)}: ${String(attempt.ms)} ms (${attempt.outcome})`,
    )
    .join("; ");
}

/**
 * The screens' code loads under way in this tab, for a test's wait (isScreenCodeLoading); a test's
 * mount starts a new set (resetLazyScreensOnMount), so a load an earlier test left holds no later one.
 */
let loadsUnderWay = new Set<object>();

/**
 * Loads a screen's code, asking again once after retryAfterMs when it fails; failing again for a
 * newer client served, the page reloads into it, once (newer-client.ts); else it tells the core's log
 * which screen, why and whether a worker controlled the page, and throws ScreenCodeNotLoaded for
 * LaterScreen to show. Either way, once the total reaches screenLoadSlowAfterMs, it tells the core's
 * log the route, the total, each attempt's time and outcome, and, under a loader, what the browser's
 * own record says of how the worker answered the chunk (VQ137).
 */
export async function loadScreenCode<T>(
  screen: string,
  load: () => Promise<T>,
  retryAfterMs: number = screenRetryMs,
): Promise<T> {
  const underWay = loadsUnderWay;
  const thisLoad = {};
  underWay.add(thisLoad);
  try {
    return await loadOrSayWhy({ screen, load, retryAfterMs }, () => {
      underWay.delete(thisLoad);
    });
  } finally {
    underWay.delete(thisLoad);
  }
}

/**
 * Test-only: whether a screen's code is still coming, its Loading… due to give way to the screen.
 * test-dom's settleAnswers waits on it: a few quiet ticks ended before a lazily loaded screen's code
 * arrived on a loaded machine (check-pr-time-2026-12-18.md §3, item 4). A page waiting only to reload
 * into a newer client has no code coming. Never called by runtime code.
 */
export function isScreenCodeLoading(): boolean {
  return loadsUnderWay.size > 0;
}

/** loadScreenCode's work; markEnded ends the load under way where the page only awaits its reload. */
async function loadOrSayWhy<T>(
  asked: {
    readonly screen: string;
    readonly load: () => Promise<T>;
    readonly retryAfterMs: number;
  },
  markEnded: () => void,
): Promise<T> {
  const { screen, load, retryAfterMs } = asked;
  const nowMs = (): number => performance.now();
  const startedMs = nowMs();
  const attempts: LoadAttempt[] = [];
  const reportIfSlow = (): void => {
    const totalMs = Math.round(nowMs() - startedMs);
    if (totalMs < screenLoadSlowAfterMs) {
      return;
    }
    const servedBy = pageWorkerOf(window).isUnderLoader
      ? workerAnswerOf(screen, startedMs)
      : undefined;
    reportFailure(
      `the ${screen} screen's code took ${String(totalMs)} ms to load: ${attemptLines(attempts)}` +
        (servedBy === undefined ? "" : `; ${servedBy}`),
    );
  };
  try {
    const result = await timedLoad(load, nowMs, attempts);
    noteScreenCodeLoaded(screen, startedMs, nowMs());
    reportIfSlow();
    return result;
  } catch {
    await waitMs(retryAfterMs);
  }
  try {
    const result = await timedLoad(load, nowMs, attempts);
    noteScreenCodeLoaded(screen, startedMs, nowMs());
    reportIfSlow();
    return result;
  } catch (cause: unknown) {
    reportIfSlow();
    const failed = new ScreenCodeNotLoaded(screen, cause);
    const worker = pageWorkerOf(window);
    if (await reloadsForNewerClient(failed, worker)) {
      // Loading… until the page goes: the newer client it reloads into shows the screen.
      markEnded();
      return await new Promise<never>(() => undefined);
    }
    reportFailure(
      new Error(
        `${failed.message} (under a loader: ${yesNo(worker.isUnderLoader)}, a service worker controls the page: ${yesNo(worker.isControlled)})`,
      ),
    );
    throw failed;
  }
}

/**
 * The resets of every module loaded so far that holds state for the tab, which test-dom's mount()
 * and test-walk's mountApp() run.
 */
const lazyResets = new Set<() => void>();

/**
 * Test-only: a module of lazy screens (later-screens.tsx, start-dialog-code.tsx), or one holding
 * what the tab remembers of its pages (remembered.ts's rememberedInTheSession, episode-reached.ts,
 * use-resource.ts), gives its reset here as
 * it loads, so a mount meets its screens cold and its pages unremembered without test-dom importing
 * it: an import from the helper made every test related to every screen, half the suite rerun for
 * one changed screen (the test-regime audit of 2026-10-31, R4). Only a module that loaded has state
 * to reset.
 */
export function resetOnEachTestMount(reset: () => void): void {
  lazyResets.add(reset);
}

/**
 * Test-only: runs every reset given to resetOnEachTestMount, and forgets the loads under way. Never
 * called by runtime code.
 */
export function resetLazyScreensOnMount(): void {
  loadsUnderWay = new Set<object>();
  for (const reset of lazyResets) {
    reset();
  }
}

/**
 * Loads the page again: under a discovery's loader, the loader's own page, which fetches the core's
 * client as it is now (D308).
 */
export function reloadPage(): void {
  window.location.reload();
}

function yesNo(is: boolean): string {
  return is ? "yes" : "no";
}

/** What happened, for its person to copy and send (K16): no person named, no secret. */
export function screenNotLoadedText(
  what: {
    readonly failed: ScreenCodeNotLoaded;
    readonly worker: PageWorker;
    readonly page: string;
  },
  userAgent: string,
): string {
  const { failed, worker, page } = what;
  return [
    "This page could not load: the code of its screen did not come.",
    `Screen: ${failed.screen}`,
    `Page: ${page}`,
    `What failed: ${failed.reason}`,
    `Under the discovery's loader: ${yesNo(worker.isUnderLoader)}`,
    `Service worker controlling the page: ${yesNo(worker.isControlled)}`,
    `Browser: ${userAgent}`,
  ].join("\n");
}

/** What happened to a screen's code that did not come on this page, and the page's worker. */
export function screenNotLoadedHere(failed: ScreenCodeNotLoaded): {
  readonly text: string;
  readonly worker: PageWorker;
} {
  const worker = pageWorkerOf(window);
  return {
    text: screenNotLoadedText(
      { failed, worker, page: window.location.pathname },
      navigator.userAgent,
    ),
    worker,
  };
}
