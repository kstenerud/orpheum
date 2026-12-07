// SPDX-License-Identifier: MPL-2.0

/**
 * How the Play page opens its playback: the decision asked for, asked for again when the page says
 * why, and opened again where a playback the server lost, or whose player gave the film's own
 * picture or sound up, stood (play.tsx's PlayHere).
 */

import { use, useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { OpenedAsContext } from "./around-file.ts";
import type { Receiving } from "./cast-receiver.tsx";
import type { PlayedHereFrom } from "./play-or-send-on.tsx";
import { mediaBackAfterFailureMs, type TellMediaBack } from "./playback-failure.ts";
import {
  openPlayback,
  type AskedAt,
  type CopyGivenUpCause,
  type Opened,
  type Reopening,
} from "./play-start-timing.ts";
import { reopenAtMostEveryMs, type ReopenAt } from "./reopen.ts";
import { startPositionMsOf } from "./router.ts";
import { useServices } from "./services.tsx";
import { useResource, type Resource } from "./use-resource.ts";
import { watchingOf, type StartCause } from "./watching.ts";

/** Why a playing page asks how the file plays again. */
export type DecideAgainCause = Extract<
  StartCause,
  | "subtitleFetched"
  | "audioChosen"
  | "originalChosen"
  | "linkCarriesOriginal"
  | "boostChosen"
  | "soundRangeChosen"
  | "raiseWanted"
  | "dataCapStarted"
>;

/**
 * Asks the server again how the file plays, saying why, and, given at, from where the video stood
 * then rather than where the server last heard it was.
 */
export type DecideAgain = (cause: DecideAgainCause, at?: ReopenAt) => void;

/**
 * Where the Play page's first playback starts, and why it is asked for: at atMs, else, a resume,
 * where the server's answer says the person left the film.
 */
export interface FirstAsk {
  readonly cause: StartCause;
  readonly atMs?: number | undefined;
  /** Whether it waits paused there (Opened's isStartPaused). */
  readonly isPaused?: boolean;
}

/**
 * Where the Play page's first playback starts in place of the resume position, and why: a cast
 * received, from where its sender stood; else where its start says, as a cast's film taken back
 * from where its receiver stood, paused there as it had it (D385 §2, D633; staging 2026-10-27). A
 * start that gives no place but says paused, a cast received or taken back whose other end said no
 * place, is a resume asked paused: it waits paused at the server's resume place (D633).
 */
export function firstAskOf(
  receiving: Receiving | undefined,
  from: PlayedHereFrom,
): FirstAsk | undefined {
  if (receiving !== undefined) {
    const { positionMs, isPaused } = receiving.cast;
    return positionMs === undefined
      ? resumeAskedOf(isPaused === true)
      : { cause: "castOver", atMs: positionMs, isPaused: isPaused === true };
  }
  const atMs = startPositionMsOf(from.start);
  const isPaused = from.isPaused === true;
  if (atMs === undefined) {
    return resumeAskedOf(isPaused);
  }
  return { cause: from.isTakenBack === true ? "castTakenBack" : "castOver", atMs, isPaused };
}

/**
 * A start that gives no place, a resume: asked paused where isPaused, waiting at the server's resume
 * place; else nothing in place of the resume (D633).
 */
function resumeAskedOf(isPaused: boolean): FirstAsk | undefined {
  return isPaused ? { cause: "playPage", isPaused } : undefined;
}

/** What the Play page shows: its decision, or, while the next is asked for, the one held. */
export function shownOf(opened: Resource<Opened>, held: Opened | undefined): Opened | undefined {
  if (opened.state === "loaded") {
    return opened.value;
  }
  return opened.state === "loading" ? held : undefined;
}

/**
 * How many times a film's opening asks its playback again after a load of it failed for good while
 * the server said the film could be read (the backstop, playback-assembled-once.md phase 3c): a node
 * that went silent and came back, whose chunks answered 503 meanwhile, stopped the film for good.
 */
export const loadFailedAsksAtMost = 3;

/**
 * Asks the page's playback again where a load of it failed for good while its film could be read,
 * at most loadFailedAsksAtMost times in its opening: at once after one that played on for
 * reopenAtMostEveryMs, else after a short wait (mediaBackAfterFailureMs), as a film that can be read
 * once its node is back is opened again (mediaBack). Once the bound is spent the player's failure
 * stands.
 */
function useLoadFailedAsks(reopenAt: (at: ReopenAt) => void): (at: ReopenAt) => void {
  const asksRef = useRef(0);
  const lastMsRef = useRef<number | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return useCallback(
    (at: ReopenAt): void => {
      if (asksRef.current >= loadFailedAsksAtMost || timerRef.current !== undefined) {
        return;
      }
      asksRef.current += 1;
      const lastMs = lastMsRef.current;
      const hasPlayedOn = lastMs === undefined || performance.now() - lastMs >= reopenAtMostEveryMs;
      timerRef.current = setTimeout(
        () => {
          timerRef.current = undefined;
          lastMsRef.current = performance.now();
          reopenAt(at);
        },
        hasPlayedOn ? 0 : mediaBackAfterFailureMs,
      );
    },
    [reopenAt],
  );
}

/**
 * How the Play page opens its playback again: a lost one at most every reopenAtMostEveryMs, saying
 * whether it does, and one whose player gave the film's own picture or sound up from where the video
 * stood, asked for again at what the server makes in its place (D323 §2, D533 §2). What played
 * before is held on screen meanwhile.
 */
function useReopening(parts: {
  readonly reopenRef: RefObject<Reopening | undefined>;
  readonly reload: () => void;
  readonly hold: () => void;
}): {
  readonly reopenPlayback: (whereNow: () => ReopenAt) => boolean;
  readonly startAtTheMade: (at: ReopenAt, cause: CopyGivenUpCause) => void;
  readonly reopenWhenBack: TellMediaBack;
} {
  const { reopenRef, reload, hold } = parts;
  // When the last lost one was opened again, on the page's clock.
  const lastReopenMsRef = useRef<number | undefined>(undefined);
  const reopen = useCallback(
    (asked: Reopening): void => {
      reopenRef.current = asked;
      hold();
      reload();
    },
    [reopenRef, reload, hold],
  );
  const reopenPlayback = useCallback(
    (whereNow: () => ReopenAt): boolean => {
      const nowMs = performance.now();
      const lastMs = lastReopenMsRef.current;
      if (lastMs !== undefined && nowMs - lastMs < reopenAtMostEveryMs) {
        return false;
      }
      lastReopenMsRef.current = nowMs;
      reopen({ whereNow, cause: "playbackGone" });
      return true;
    },
    [reopen],
  );
  const startAtTheMade = useCallback(
    (at: ReopenAt, cause: CopyGivenUpCause): void => {
      reopen({ whereNow: () => at, cause });
    },
    [reopen],
  );
  const reopenAt = useCallback(
    (at: ReopenAt): void => {
      reopen({ whereNow: () => at, cause: "mediaBack" });
    },
    [reopen],
  );
  const askAfterLoadFailed = useLoadFailedAsks(reopenAt);
  const reopenWhenBack = useCallback<TellMediaBack>(
    (at, why) => {
      (why === "loadFailed" ? askAfterLoadFailed : reopenAt)(at);
    },
    [reopenAt, askAfterLoadFailed],
  );
  return { reopenPlayback, startAtTheMade, reopenWhenBack };
}

/**
 * The Play page's decision for the file, asked for again when decideAgain says why, and opened again
 * where a playback the server lost is when its new one comes, once reopenPlayback is told so, which
 * says whether it is: not within reopenAtMostEveryMs of the last. held is what played before, shown
 * while the new one is asked for.
 */
export function useOpenedPlayback(
  fileId: number,
  first: FirstAsk | undefined,
): {
  readonly opened: Resource<Opened>;
  readonly held: Opened | undefined;
  readonly decideAgain: DecideAgain;
  readonly reopenPlayback: (whereNow: () => ReopenAt) => boolean;
  readonly startAtTheMade: (at: ReopenAt, cause: CopyGivenUpCause) => void;
  readonly reopenWhenBack: TellMediaBack;
} {
  const { api, playableFormats } = useServices();
  const itemId = use(OpenedAsContext); // the title it plays as (B0 question 20)
  // Why the next decision is asked for: the page's opening, unless something asked it again; and
  // where the video stood when it did, for the next to start from, when it said.
  const nextCauseRef = useRef<StartCause>(first?.cause ?? "playPage");
  const nextAtRef = useRef<AskedAt | undefined>(
    first === undefined ? undefined : { positionMs: first.atMs, isPaused: first.isPaused === true },
  );
  // Where a playback opened again is, read as its new one comes, for that to start from, and why it
  // is: the server lost it, or its player gave the film's own picture or sound up; and when the last
  // lost one
  // was opened again, on the page's clock.
  const reopenRef = useRef<Reopening | undefined>(undefined);
  const [held, setHeld] = useState<Opened | undefined>(undefined);
  const [opened, reload] = useResource(
    `play/${String(fileId)}/${String(itemId)}`,
    async (): Promise<Opened> => {
      const cause = nextCauseRef.current;
      const askedAt = nextAtRef.current;
      nextCauseRef.current = "playPage";
      nextAtRef.current = undefined;
      const reopen = reopenRef.current;
      reopenRef.current = undefined;
      if (reopen === undefined) {
        setHeld(undefined);
      }
      return await openPlayback({
        watching: watchingOf(api),
        fileId,
        itemId,
        playableFormats: playableFormats(),
        cause,
        askedAt,
        reopen,
      });
    },
    { isSingleUse: true },
  ); // a playback opened is this page's alone, never the tab's (D478)
  const decideAgain = useCallback(
    (cause: DecideAgainCause, at?: ReopenAt) => {
      nextCauseRef.current = cause;
      nextAtRef.current = at;
      reload();
    },
    [reload],
  );
  const { reopenPlayback, startAtTheMade, reopenWhenBack } = useReopening({
    reopenRef,
    reload,
    hold: () => {
      setHeld(opened.state === "loaded" ? opened.value : undefined);
    },
  });
  return { opened, held, decideAgain, reopenPlayback, startAtTheMade, reopenWhenBack };
}
