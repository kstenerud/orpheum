// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk/problem";
import { createContext, use, type Context } from "react";

/**
 * How a screen asks the server again (D237): after firstMs, then, while the answer is unchanged,
 * after twice the last wait, up to longestMs; after firstMs again once it changes.
 */
export interface PollWaits {
  readonly firstMs: number;
  readonly longestMs: number;
  /** The wait after a read that failed, every time. */
  readonly failedMs: number;
}

/** What one ask of a poll came to: what it read changed what is shown, or did not, or it failed. */
export type AskOutcome = "changed" | "unchanged" | "failed";

/**
 * One ask of a poll: it reads, and tells answered what that came to. signal aborts when the poll
 * gives the ask up (askAnswersWithinMs), so a read that honours it stops, and what it answers after
 * is no longer heard; a test's hand poller gives none.
 */
export type Ask = (answered: (outcome: AskOutcome) => void, signal?: AbortSignal) => void;

/** What polls for a screen: start runs ask as its schedule says until the returned stop. */
export interface Poller {
  readonly start: (ask: Ask) => () => void;
}

/** A poller on polling's schedule, backing off while nothing changes (pollUntilStopped). */
export function backingOffPoller(
  polling: PollWaits,
  answersWithinMs: number = askAnswersWithinMs,
): Poller {
  return { start: (ask) => pollUntilStopped(polling, ask, answersWithinMs) };
}

/** A backing-off poller whose waits change, and how to change them. */
export interface ChangingWaitsPoller {
  readonly poller: Poller;
  /** Changes the waits: each poll waits by them from its next wait on. */
  readonly setWaits: (polling: PollWaits) => void;
}

/**
 * A backing-off poller on polling's schedule until setWaits changes it, when each poll it runs
 * takes the new waits from its next wait on and goes on: the server's client settings, once read.
 * One poller, so its screens are not started again: a new poller read every polled screen again at
 * once, so each was read twice as the page started (the audit of 2026-10-25, W3).
 */
export function changingWaitsPoller(
  polling: PollWaits,
  answersWithinMs: number = askAnswersWithinMs,
): ChangingWaitsPoller {
  let waits = polling;
  return {
    poller: { start: (ask) => pollUntilStopped(() => waits, ask, answersWithinMs) },
    setWaits: (changed) => {
      waits = changed;
    },
  };
}

/**
 * How long a poll waits for one ask to answer before it gives the ask up as failed and asks again
 * after the failed wait. The client's requests have no timeout of their own, and a poll asks again
 * only once the last ask answered, so one request that never answered (over the discovery's WebRTC
 * transport on a TV, staging, 2026-10-24) stopped a page's refresh for good. A fixed safety bound,
 * not a setting: twice the longest wait D237 starts with, and over twice the slowest answer staging
 * has seen, a realm sign-in's two connections at 28 s (2026-10-23), so an ask still answering is
 * never given up.
 */
export const askAnswersWithinMs = 60_000;

/**
 * The waits of a screen showing what the server changes in the background, 2 s to 30 s, and 5 s
 * after a read that failed (D237 §1):
 * the settings' starting values, which the server's client settings replace once read. The core's
 * TestRegistry_TheWebClientsWaitsBeforeItReadsThemAreTheScreenRefreshSettingsStarts holds them equal.
 */
export const backgroundChangeWaits: PollWaits = {
  firstMs: 2000,
  longestMs: 30_000,
  failedMs: 5000,
};

/**
 * The poller of a screen showing what the server changes in the background, a scan,
 * identification, artwork, the jobs (D237 §1).
 */
const backgroundChangesPoller: Poller = backingOffPoller(backgroundChangeWaits);

/** Whether the page shows: its tab is in front, not hidden or minimised. */
function isShown(): boolean {
  return document.visibilityState === "visible";
}

/**
 * Calls shown each time the page is shown again, its tab come back or its window taking the focus,
 * until the returned function: how a poller hears the page back, its asks having rested while it was
 * hidden (shownAndEveryPoller, pollUntilStopped; D891 §3).
 */
function whenShown(shown: () => void): () => void {
  const hear = (): void => {
    if (isShown()) {
      shown();
    }
  };
  document.addEventListener("visibilitychange", hear);
  window.addEventListener("focus", hear);
  return () => {
    document.removeEventListener("visibilitychange", hear);
    window.removeEventListener("focus", hear);
  };
}

/**
 * A poller that asks each time the page is shown again (its tab comes back, or its window takes the
 * focus) and every everyMs while it shows: for what changes out of the server's sight, as a release
 * (D462 §10.9), where backing off has nothing to follow. One ask at a time: one still out when the
 * next is due is that one, and one with no answer within answersWithinMs is given up and aborted.
 */
export function shownAndEveryPoller(
  everyMs: number,
  answersWithinMs: number = askAnswersWithinMs,
): Poller {
  return {
    start: (ask) => {
      let asking:
        | { readonly aborter: AbortController; readonly giveUp: ReturnType<typeof setTimeout> }
        | undefined;
      const askNow = (): void => {
        if (asking !== undefined || !isShown()) {
          return;
        }
        const aborter = new AbortController();
        const done = (): void => {
          if (asking?.aborter === aborter) {
            clearTimeout(asking.giveUp);
            asking = undefined;
          }
        };
        const giveUp = setTimeout(() => {
          done();
          aborter.abort(new Error("an update read had no answer and was given up"));
        }, answersWithinMs);
        asking = { aborter, giveUp };
        ask(done, aborter.signal);
      };
      const timer = setInterval(askNow, everyMs);
      const stopHearingShown = whenShown(askNow);
      return () => {
        clearInterval(timer);
        stopHearingShown();
        if (asking !== undefined) {
          clearTimeout(asking.giveUp);
          asking.aborter.abort(new Error("the page stopped reading the update"));
          asking = undefined;
        }
      };
    },
  };
}

/**
 * poller, until isDone: an ask due once isDone says so asks nothing and ends the poll for good, as a
 * list read again only until it is whole (a film's scrub-bar pictures, trickplay.md §5).
 */
export function pollerUntil(poller: Poller, isDone: () => boolean): Poller {
  return {
    start: (ask) => {
      let isStopped = false;
      const end = (): void => {
        if (!isStopped) {
          isStopped = true;
          stop();
        }
      };
      const stop = poller.start((answered, signal) => {
        if (isDone()) {
          end();
          return;
        }
        ask(answered, signal);
      });
      return end;
    },
  };
}

/**
 * The wait before the next ask, after lastWaitMs and what the last ask came to. Only an unchanged
 * answer backs off: a failure is no answer, and a screen open while the server restarts asks again
 * after the failed wait each time, so it shows the server's answer soon after it is up (D237).
 */
export function nextWaitMs(polling: PollWaits, lastWaitMs: number, outcome: AskOutcome): number {
  if (outcome === "failed") {
    return polling.failedMs;
  }
  if (outcome === "changed") {
    return polling.firstMs;
  }
  return Math.min(lastWaitMs * 2, polling.longestMs);
}

/**
 * Asks again and again as polling says (read again for each wait, when a function), until the
 * returned function stops it: the first ask after polling.firstMs, and each after the wait nextWaitMs gives once the last ask said, through
 * answered, what it came to. An ask that has not answered within answersWithinMs is failed: its
 * signal aborts, the failure is reported (reportFailure), and what it answers later is not heard.
 * An ask due while the page is hidden waits for it to show, and is asked once as it does (D891 §3,
 * whenShown): a hidden tab read Home, the libraries and the lists it held every 30 s for as long as
 * it stayed open (the API audit of 2026-12-30, §3).
 */
export function pollUntilStopped(
  polling: PollWaits | (() => PollWaits),
  ask: Ask,
  answersWithinMs: number = askAnswersWithinMs,
): () => void {
  const waits = typeof polling === "function" ? polling : (): PollWaits => polling;
  let isStopped = false;
  let waitMs = waits().firstMs;
  let isDueWhenShown = false;
  let timer = setTimeout(askWhenShown, waitMs);
  const stopHearingShown = whenShown(() => {
    if (isDueWhenShown) {
      isDueWhenShown = false;
      askNow();
    }
  });
  function askWhenShown(): void {
    if (isShown()) {
      askNow();
    } else {
      isDueWhenShown = true;
    }
  }
  function askNow(): void {
    const aborter = new AbortController();
    let isAnswered = false;
    const answer = (outcome: AskOutcome): void => {
      if (isStopped || isAnswered) {
        return;
      }
      isAnswered = true;
      waitMs = nextWaitMs(waits(), waitMs, outcome);
      timer = setTimeout(askWhenShown, waitMs);
    };
    timer = setTimeout(() => {
      const givenUp = new Error(
        `a background refresh had no answer within ${String(answersWithinMs / 1000)} s; it was given up and is asked again`,
      );
      givenUp.name = "TimeoutError";
      answer("failed");
      aborter.abort(givenUp);
      reportFailure(givenUp);
    }, answersWithinMs);
    const timeout = timer;
    ask((outcome) => {
      clearTimeout(timeout);
      answer(outcome);
    }, aborter.signal);
  }
  return () => {
    isStopped = true;
    clearTimeout(timer);
    stopHearingShown();
  };
}

/**
 * The waits the server's client settings say, in seconds, as a screen waits them; D237's starting
 * waits before they are read. A longest wait shorter than the first is the first.
 */
export function clientWaits(
  read:
    | {
        readonly firstSeconds: number;
        readonly longestSeconds: number;
        readonly failedSeconds: number;
      }
    | undefined,
): PollWaits {
  if (read === undefined) {
    return backgroundChangeWaits;
  }
  return {
    firstMs: read.firstSeconds * 1000,
    longestMs: Math.max(read.firstSeconds, read.longestSeconds) * 1000,
    failedMs: read.failedSeconds * 1000,
  };
}

/**
 * The poller screens showing what the server changes in the background use: backgroundChangesPoller until
 * the server's client settings say the waits an admin set (screenRefreshFirstWaitSeconds,
 * screenRefreshLongestWaitSeconds and screenRefreshFailedWaitSeconds).
 */
export const BackgroundChangesContext: Context<Poller> =
  createContext<Poller>(backgroundChangesPoller);

/** The poller of a screen showing what the server changes in the background (D237). */
export function useBackgroundChangesPoller(): Poller {
  return use(BackgroundChangesContext);
}
