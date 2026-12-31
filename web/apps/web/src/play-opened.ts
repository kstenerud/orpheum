// SPDX-License-Identifier: MPL-2.0

/**
 * How the Play page opens its playback: the decision asked for, asked for again when the page says
 * why, and opened again where a playback the server lost, or whose player gave the film's own
 * picture or sound up, stood (play.tsx's PlayHere).
 */

import {
  openPlaybackSession,
  type PlaybackRules,
  type PlaybackSession,
  type PlaybackState,
  type SessionAsk,
} from "@orpheum/player";
import type { Api } from "@orpheum/sdk/client";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import { reportFailure } from "@orpheum/sdk/problem";
import { use, useCallback, useEffect, useState, type RefObject } from "react";

import { OpenedAsContext } from "./around-file.ts";
import type { Receiving } from "./cast-receiver-moves.ts";
import type { TellMediaBack } from "./playback-failure.ts";
import { askPlayback, openedOf, type Opened, type PageAsk } from "./play-start-timing.ts";
import { pageReportContexts } from "./play-state-video-events.ts";
import type { ReopenAt } from "./reopen.ts";
import { startPositionMsOf, type PlayStart } from "./router.ts";
import { useLatest } from "./latest.ts";
import { useServices, type PathMoves } from "./services.ts";
import { isPressKeepersPause } from "./start-refused.ts";
import type { Resource } from "./use-resource.ts";
import { watchingOf, type PlaybackDecision, type StartCause } from "./watching.ts";

/** Why a playing page asks how the file plays again. */
export type DecideAgainCause = Extract<
  StartCause,
  | "subtitleFetched"
  | "audioChosen"
  | "originalChosen"
  | "linkCarriesOriginal"
  | "boostChosen"
  | "soundRangeModeChosen"
  | "raiseWanted"
  | "dataCapStarted"
>;

/**
 * Asks the server again how the file plays, saying why, and, given at, from where the video stood
 * then rather than where the server last heard it was.
 */
export type DecideAgain = (cause: DecideAgainCause, at?: ReopenAt) => void;

/**
 * Where the Play page's first playback starts, and why it is asked for: at positionMs, else, a resume,
 * where the server's answer says the person left the film.
 */
export interface FirstAsk {
  readonly cause: StartCause;
  readonly positionMs?: number | undefined;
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
      : { cause: "castOver", positionMs, isPaused: isPaused === true };
  }
  const positionMs = startPositionMsOf(from.start);
  const isPaused = from.isPaused === true;
  if (positionMs === undefined) {
    return resumeAskedOf(isPaused);
  }
  return { cause: from.isTakenBack === true ? "castTakenBack" : "castOver", positionMs, isPaused };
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
 * What the Play page's session does (PlaybackRules): a lost playback, or one whose player gave the
 * film's own picture or sound up, opened again where it stood; its interest said; let go of as the
 * page leaves it; reported on its video until the view lets that go, the video staying on screen
 * until the next plays; and its own file sought to its start as its media loads.
 */
const playPageRules: PlaybackRules = {
  shouldReopenWhenGone: true,
  shouldSendInterest: true,
  shouldLetGoAtEnd: true,
  shouldReopenWhenCopyGivenUp: true,
  shouldReportUntilItsVideoGoes: true,
  shouldSeekToTheStart: true,
};

/** How the page asks for a playback its session asks for (PageAsk): the first by first. */
function pageAskOf(asked: SessionAsk, first: FirstAsk | undefined): PageAsk {
  const { again, isReopen } = asked;
  if (again === undefined) {
    return {
      cause: first?.cause ?? "playPage",
      askedAt:
        first === undefined
          ? undefined
          : { positionMs: first.positionMs, isPaused: first.isPaused === true },
      isReopen,
    };
  }
  const { cause, positionMs, durationMs } = again;
  return {
    cause,
    askedAt: { positionMs, isPaused: again.isPaused === true, durationMs },
    isReopen,
  };
}

/** What the Play page shows of its session: its playback, the one held, and what it was told. */
export interface Seen {
  readonly session: PlaybackSession | undefined;
  readonly opened: Resource<Opened>;
  /** What played before, shown while a lost one is opened again. */
  readonly held: Opened | undefined;
  /**
   * What plays on screen while the playback asked for again in its place is asked for and readied
   * out of sight (play-handover.ts), until the page says it has taken over (handedOver).
   */
  readonly outgoing: Opened | undefined;
  /**
   * The video the last ask again was asked in, the one on screen kept for the next playback
   * (SeenOfPage's keptAtTheAsk); undefined where that ask handed over, or none was asked.
   */
  readonly keptAcrossTheAsk: HTMLVideoElement | undefined;
  /** Why the core refused the reports for good, once it has; undefined while it has not. */
  readonly refusal: unknown;
}

/** The opened shown for a playing decision: the one shown already where it is that playback's. */
function openedOfPlaying(
  seen: Seen,
  playing: { readonly decision: PlaybackDecision; readonly startPositionMs: number },
  isStartPaused: boolean,
): Opened {
  const { opened } = seen;
  if (
    opened.state === "loaded" &&
    opened.value.decision.mediaToken === playing.decision.mediaToken
  ) {
    return opened.value;
  }
  const decision = { ...playing.decision, resumePositionMs: playing.startPositionMs };
  return isStartPaused ? { decision, isStartPaused } : { decision };
}

/**
 * What the page holds as a lost playback is opened again: what played, unless something plays on
 * screen while one is readied to take over from it, when what it held stays.
 */
function heldAsReopened(seen: Seen): Opened | undefined {
  if (seen.outgoing === undefined && seen.opened.state === "loaded") {
    return seen.opened.value;
  }
  return seen.held;
}

/**
 * How the Play page shows its session: whether a playback started paused, by its media token; and,
 * read at an ask, the video on screen where the ask is asked in it rather than handed over from it
 * (play-handover.ts's videoKeptAcrossTheAsk: it is in its own full screen, an iPhone's player).
 */
export interface SeenOfPage {
  readonly isStartPaused: (mediaToken: string) => boolean;
  readonly keptAtTheAsk: HTMLVideoElement | undefined;
}

/**
 * What the page shows after its session became state: asking anew keeps what plays on screen, as
 * outgoing, until what is asked for takes over from it (play-handover.ts), and the first ask shows
 * nothing; where the ask keeps the video on screen (keptAtTheAsk), asking anew shows nothing until
 * it plays, the next loaded into that one video, which stays in the document (keepAcrossTheAsk);
 * opening a lost one again holds what played, or keeps what plays on screen while one is readied to
 * take over from it; a refusal keeps what plays, told.
 */
export function seenAfter(seen: Seen, state: PlaybackState, page: SeenOfPage): Seen {
  const { isStartPaused, keptAtTheAsk } = page;
  const nothingTold = { refusal: undefined };
  switch (state.phase) {
    case "asking":
      return {
        ...seen,
        ...nothingTold,
        opened: { state: "loading" },
        held: undefined,
        outgoing:
          keptAtTheAsk === undefined
            ? (seen.outgoing ?? shownOf(seen.opened, seen.held))
            : undefined,
        keptAcrossTheAsk: keptAtTheAsk,
      };
    case "reopening":
      return { ...seen, ...nothingTold, opened: { state: "loading" }, held: heldAsReopened(seen) };
    case "playing": {
      const opened = openedOfPlaying(seen, state, isStartPaused(state.decision.mediaToken));
      return { ...seen, opened: { state: "loaded", value: opened }, refusal: undefined };
    }
    case "refused":
      return { ...seen, refusal: state.cause };
    case "notStarted":
      return { ...seen, ...nothingTold, opened: { state: "failed", cause: state.cause } };
    case "failed":
    case "ended":
      return seen; // a view's player fails in the view; the session ends as the page goes
  }
}

/**
 * What the page shows once the playback with mediaToken took over from what played on screen
 * (play-handover.ts): it alone, where it is the one the session plays.
 */
export function handedOverTo(seen: Seen, mediaToken: string): Seen {
  const { opened } = seen;
  return opened.state === "loaded" && opened.value.decision.mediaToken === mediaToken
    ? { ...seen, outgoing: undefined }
    : seen;
}

/** What usePlaySession hands the page: what it shows, and its ways to ask again. */
interface PlaySession extends Seen {
  readonly decideAgain: DecideAgain;
  readonly reopenWhenBack: TellMediaBack;
  /** Says the playback with this media token took over from what played on screen (handedOverTo). */
  readonly handedOver: (mediaToken: string) => void;
}

/** What the Play page opens its session with: its services', its file's, and its first ask. */
interface PageOfSession {
  readonly api: Api;
  readonly pathMoves: PathMoves | undefined;
  readonly fileId: number;
  readonly itemId: number | undefined;
  readonly firstAsk: FirstAsk | undefined;
  /** The formats the device plays, read at each ask. */
  readonly formatsOf: RefObject<() => PlayableFormats>;
}

/**
 * Opens the Play page's playback session, by the page's rules: each playback asked for by the page's
 * ask (askPlayback), each started where the page's opening says, noting in isPausedAt whether it
 * starts paused.
 */
function openPlayPageSession(
  page: PageOfSession,
  isPausedAt: Map<string, boolean>,
  left: AbortSignal,
): PlaybackSession {
  const { api, fileId, itemId, firstAsk, formatsOf } = page;
  const watching = watchingOf(api);
  return openPlaybackSession({
    api,
    ask: { kind: "own", fileId, itemId, cause: firstAsk?.cause ?? "playPage" },
    formats: formatsOf.current(),
    media: {},
    reportContexts: pageReportContexts(page.pathMoves),
    isNoPersonsPause: isPressKeepersPause,
    rules: playPageRules,
    nowMs: () => performance.now(),
    asks: async (asked) =>
      await askPlayback({
        watching,
        fileId,
        itemId,
        playableFormats: formatsOf.current(),
        asked: pageAskOf(asked, firstAsk),
        signal: left,
      }),
    startPositionMs: (decision, asked) => {
      const opened = openedOf(decision, pageAskOf(asked, firstAsk));
      isPausedAt.set(decision.mediaToken, opened.isStartPaused === true);
      return opened.decision.resumePositionMs;
    },
  });
}

/** What the Play page shows before its session is opened: its playback loading, nothing else. */
const nothingSeenYet: Seen = {
  session: undefined,
  opened: { state: "loading" },
  held: undefined,
  outgoing: undefined,
  keptAcrossTheAsk: undefined,
  refusal: undefined,
};

/**
 * The Play page's playback session (playback-assembled-once.md phase 3c): it asks for the file's
 * playback (askPlayback), the first by first; asks again when decideAgain says why; opens one the
 * server lost again where its video has got to as the core answers, at most every
 * reopenAtMostEveryMs, else tells the refusal; one whose player gave the film's own picture or sound
 * up from where it stood; and one whose film can be read again (reopenWhenBack). Each video the page
 * shows attaches to it (PlaybackSession.attach). It ends, letting go, as the page goes. At each ask
 * after its first, keptAtTheAsk says the video on screen the ask is asked in, if it is not handed
 * over from (SeenOfPage).
 */
export function usePlaySession(
  fileId: number,
  first: FirstAsk | undefined,
  keptAtTheAsk: () => HTMLVideoElement | undefined,
): PlaySession {
  const { api, playableFormats, pathMoves } = useServices();
  const itemId = use(OpenedAsContext); // the title it plays as (B0 question 20)
  // The formats the device plays, read at each ask.
  const formatsOf = useLatest(playableFormats);
  const keptOf = useLatest(keptAtTheAsk); // the video an ask again keeps, read at each
  // The first ask, as the page opened; a later one is the session's.
  const [firstAsk] = useState(first);
  const [seen, setSeen] = useState<Seen>(nothingSeenYet);
  useEffect(() => {
    const isPausedAt = new Map<string, boolean>();
    const page = { api, pathMoves, fileId, itemId, firstAsk, formatsOf };
    const leaving = new AbortController(); // an unanswered ask given up as the page goes
    const session = openPlayPageSession(page, isPausedAt, leaving.signal);
    const isStartPaused = (mediaToken: string): boolean => isPausedAt.get(mediaToken) === true;
    const opening = { isStartPaused, keptAtTheAsk: undefined }; // nothing on screen yet
    setSeen((seenNow) => seenAfter({ ...seenNow, session }, session.state, opening));
    const stopHearing = session.subscribe((state) => {
      if (state.phase === "notStarted") {
        reportFailure(state.cause);
      }
      const kept = state.phase === "asking" ? keptOf.current() : undefined; // as the ask is made
      setSeen((seenNow) => seenAfter(seenNow, state, { isStartPaused, keptAtTheAsk: kept }));
    });
    return () => {
      stopHearing();
      leaving.abort();
      session.end("left");
    };
  }, [api, formatsOf, keptOf, pathMoves, fileId, itemId, firstAsk]);
  const { session } = seen;
  const decideAgain = useCallback<DecideAgain>(
    (cause, at) => {
      session?.askAgainFor({
        cause,
        positionMs: at?.positionMs,
        isPaused: at?.isPaused,
        durationMs: at?.durationMs,
      });
    },
    [session],
  );
  const reopenWhenBack = useCallback<TellMediaBack>(
    (at, why) => {
      session?.mediaBack(at, why);
    },
    [session],
  );
  const handedOver = useCallback((mediaToken: string) => {
    setSeen((seenNow) => handedOverTo(seenNow, mediaToken));
  }, []);
  return { ...seen, decideAgain, reopenWhenBack, handedOver };
}

/**
 * Where the Play page's film plays here from (PlayStart); paused there where isPaused, as a cast's
 * receiver had it as its sender took the film over (D385 §2).
 */
export interface PlayedHereFrom {
  readonly start: PlayStart;
  readonly isPaused?: boolean;
  /** Whether it comes back from a cast its person was watching until now (PlaysHereFrom, D633). */
  readonly isTakenBack?: true;
  /** Which time the page plays it here, so playing it again here starts its playback afresh. */
  readonly round: number;
}
