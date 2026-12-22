// SPDX-License-Identifier: MPL-2.0

/**
 * The window a person's own start asks the core to start it in, by what caused the start (D628 §5,
 * D633): how far behind and ahead of its point the core may begin it, on a chunk's start, which a
 * device seeks to fastest. One rule, startWindowOf, from one cause each start states by type
 * (startWindowCauseOf). A Watch Together viewer's start is not one of these (the web's together-start.ts).
 */

import type { components } from "./gen/api.ts";

/**
 * Why a page asks the server for a playback: for the server's log (a phone's playback started over
 * by itself and nothing said what started it, staging, 2026-10-14), and for its start's window.
 */
export type StartCause = NonNullable<components["schemas"]["StartPlaybackInputBody"]["cause"]>;

/** How far behind and ahead of its point a start on a ladder may begin, in ms (D628 §1). */
export type StartWindow = Required<
  Pick<components["schemas"]["StartPlaybackInputBody"], "startBehindMs" | "startAheadMs">
>;

/**
 * What caused a start, as its window tells it apart (D633): a resume where the person left the
 * film; a place the person picked; a restart in the middle of play, as a track or a quality changed;
 * a restart after a stall or a give-up. Start over is a start picked at 0:00.
 */
export type StartWindowCause = "resume" | "placePicked" | "restartMidPlay" | "restartAfterStall";

/**
 * Where a start begins, as far as the page knows: its point, undefined where the core holds it (a
 * resume); the film's length, where known; and where the start lands at a skip's end, that end,
 * which the start never goes behind.
 */
export interface StartPlace {
  readonly pointMs?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly skipEndMs?: number | undefined;
}

/**
 * A resume's window (D628 §3): a few seconds behind and nothing ahead, as a resume ahead of its place
 * loses footage the person has not seen and a few seconds again do not matter (the owner, 2026-12-07).
 */
export const soloStartWindow: StartWindow = { startBehindMs: 3000, startAheadMs: 0 };

/** How far behind its point most starts may begin: a few seconds early go unnoticed (D628 §3). */
const behindMs = 3000;

/** How far behind a restart in the middle of play may begin: they were just there (D633). */
const midPlayBehindMs = 500;

/** How far ahead a start near the film's start may begin, nothing lying behind it (D633). */
const nearTheStartAheadMs = 500;

/** How near the film's end a start asks nothing ahead, there being nothing ahead to start on. */
const nearTheEndMs = 500;

/** Each cause's window, away from the film's start and end (the owner's table, D633). */
const windowByCause: Readonly<Record<StartWindowCause, StartWindow>> = {
  resume: soloStartWindow,
  placePicked: { startBehindMs: behindMs, startAheadMs: 0 },
  restartMidPlay: { startBehindMs: midPlayBehindMs, startAheadMs: 0 },
  restartAfterStall: { startBehindMs: behindMs, startAheadMs: 0 },
};

/**
 * The window a start caused by cause asks for at place (D633): its cause's; within behindMs of the
 * film's start, back to 0 and half a second ahead; within nearTheEndMs of its end, nothing ahead;
 * and never behind a skip's end it lands at, the floor. Where the point is the core's (a resume),
 * its cause's.
 */
export function startWindowOf(cause: StartWindowCause, place: StartPlace): StartWindow {
  const { pointMs, skipEndMs } = place;
  if (pointMs === undefined) {
    return windowByCause[cause];
  }
  const window = windowAt(cause, pointMs, place.durationMs);
  if (skipEndMs === undefined || skipEndMs > pointMs) {
    return window;
  }
  const toTheSkipsEndMs = Math.round(pointMs - skipEndMs);
  return { ...window, startBehindMs: Math.min(window.startBehindMs, toTheSkipsEndMs) };
}

/** cause's window at pointMs, near the film's start or its end (durationMs, where known) or neither. */
function windowAt(
  cause: StartWindowCause,
  pointMs: number,
  durationMs: number | undefined,
): StartWindow {
  if (pointMs < behindMs) {
    return { startBehindMs: Math.max(0, Math.round(pointMs)), startAheadMs: nearTheStartAheadMs };
  }
  if (durationMs !== undefined && durationMs - pointMs <= nearTheEndMs) {
    return { startBehindMs: behindMs, startAheadMs: 0 };
  }
  return windowByCause[cause];
}

/**
 * What caused a start asked for with each cause, for its window: every cause a page can ask with is
 * named, so a new one cannot compile without its window. A Play page's ask, a warm-up's and Up
 * next's resume (Up next's from 0:00, its point); a cast taken over and an address's place, Start
 * over's 0:00 too, are places picked; a track, the original, a boost, a sound range, a raise or a
 * data cap restarts in the middle of play, as does a cast taken back to play on here, its person
 * watching it a moment ago (the owner, 2026-12-07); a playback lost, a copy given up or a film back
 * restarts after a stall.
 */
const causeOfAsk: Readonly<Record<StartCause, StartWindowCause>> = {
  filmPage: "resume",
  upNext: "resume",
  playPage: "resume",
  warmUpStale: "resume",
  warmUpOffLadder: "resume",
  warmUpFailed: "resume",
  castOver: "placePicked",
  subtitleFetched: "restartMidPlay",
  audioChosen: "restartMidPlay",
  originalChosen: "restartMidPlay",
  linkCarriesOriginal: "restartMidPlay",
  boostChosen: "restartMidPlay",
  soundRangeModeChosen: "restartMidPlay",
  raiseWanted: "restartMidPlay",
  dataCapStarted: "restartMidPlay",
  castTakenBack: "restartMidPlay",
  playbackGone: "restartAfterStall",
  ownPictureGivenUp: "restartAfterStall",
  ownSoundGivenUp: "restartAfterStall",
  mediaBack: "restartAfterStall",
};

/** What caused a start asked for with cause, for its window (causeOfAsk). */
export function startWindowCauseOf(cause: StartCause): StartWindowCause {
  return causeOfAsk[cause];
}

/** The window a start asked for asks, by its cause and its point and the film's length. */
export function windowAskedFor(asked: {
  readonly cause: StartCause;
  readonly startPositionMs?: number | undefined;
  readonly durationMs?: number | undefined;
}): StartWindow {
  return startWindowOf(startWindowCauseOf(asked.cause), {
    pointMs: asked.startPositionMs,
    durationMs: asked.durationMs,
  });
}

/**
 * Where a start at pointMs that asked window plays from, given the place the core answered: there,
 * a chunk's start, where it lies in the window; else at the point itself, a slower seek, as the
 * window holds no chunk start and the chunk holding the point begins further back than asked
 * (D628 §2, §5).
 */
export function startPlaceOf(pointMs: number, window: StartWindow, answeredMs: number): number {
  const isInWindow =
    answeredMs >= pointMs - window.startBehindMs && answeredMs <= pointMs + window.startAheadMs;
  return isInWindow ? answeredMs : pointMs;
}
