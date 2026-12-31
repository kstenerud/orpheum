// SPDX-License-Identifier: MPL-2.0

import type { ChunkedPlayback, playChunked } from "@orpheum/player";
import { askStartAhead, isWebAudioLate } from "@orpheum/player/without-hls";
import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { ownMediaLoadsSender } from "@orpheum/sdk/media-credentials";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import {
  leavePlayback,
  ownPlaybackAsked,
  requestPlayback as requestPlaybackOfTheCore,
  type OwnAskAdded,
} from "@orpheum/sdk/playback-request";
import type { StartCause } from "@orpheum/sdk/start-window";
import { NextWarmUp, playOnWarmUp, type WarmUp } from "@orpheum/sdk/warm-up";

import { isFlagOn } from "./browser-flags.ts";
import { browserStorage } from "./browser-storage.ts";
import { deviceDataCapKbps, deviceDataCaps } from "./data-cap.ts";
import { noteDecisionTimes } from "./decision-times.ts";
import type { LadderOffer, startOn } from "./moving-down.ts";
import { useServices } from "./services.ts";
import { soundLatencyMemory } from "./sound-latency.ts";
import { monotonicMs } from "./use-together.ts";

/** The server's decision on how a file plays here (cut-a §6). */
export type PlaybackDecision = components["schemas"]["StartPlaybackOutputBody"];

/** Whether decision plays the film's own file, as it is, rather than chunks of its ladder. */
export function playsOwnFile(decision: PlaybackDecision): boolean {
  return decision.delivery === "direct" && decision.onLadder === undefined;
}

export type { StartCause } from "@orpheum/sdk/start-window";

/**
 * Why a page asks for a playback, and, where it knows the place, where it starts it in place of the
 * resume position answered: the start's point, which its window, by its cause, chooses the chunk
 * around (D628 §6, D633), and the film's length where its video knows it. The log says both: a film
 * whose audio track was changed three minutes in started again from its beginning, and the log said
 * only resumePositionMs=0 (staging, 2026-10-26).
 */
export interface StartAsked {
  readonly cause: StartCause;
  readonly startPositionMs?: number | undefined;
  readonly durationMs?: number | undefined;
  /**
   * The title the file was opened from, which it plays as: one file filed both as a film and as an
   * episode plays as the one opened (B0 question 20). Undefined for the title it is filed as first.
   */
  readonly itemId?: number | undefined;
  /** Aborts as the page goes: its ask is given up, never waited on (the owner's Chrome, 2026-12-31). */
  readonly signal?: AbortSignal | undefined;
}

/** How many playbacks this page has asked for since it loaded, which the server logs beside each. */
const pageStarts = { count: 0 };

/**
 * What this page adds to each of its own asks (OwnAskExtras): its start's number, whether the
 * device's network is limited and its kind, and whether its sound through Web Audio plays late.
 */
async function pagesAskExtras(): Promise<OwnAskAdded> {
  pageStarts.count += 1;
  const pageStart = pageStarts.count;
  // A cap just chosen is the core's before it decides (D493): its re-ask, dataCapStarted, plays by it.
  const caps = deviceDataCaps();
  await caps.written();
  return {
    pageStarts: pageStart,
    // This device's sound through Web Audio plays too late to raise a sound by: a raise levelling
    // wants is its ladder's sound's (D436).
    ...(isWebAudioLate(soundLatencyMemory()) ? { isWebAudioLate: true } : {}),
    // On a limited network the core applies the device's quality for limited networks (D850 §1): a rung
    // of its ladder (D488), or the film's own file chosen where the cap is at or above its rate
    // (D491). The network's kind is for the core's log.
    isNetworkLimited: caps.isLimited(),
    networkKind: caps.kind(),
  };
}

/**
 * Asks the server how a file plays in this browser, and why it asks; nothing of where it is (D247
 * §11). The ask is the SDK's (ownPlaybackAsked), with what this page adds to it (pagesAskExtras).
 */
export async function requestPlayback(
  api: Api,
  fileId: number,
  asked: StartAsked & { readonly playableFormats: PlayableFormats },
): Promise<PlaybackDecision> {
  const askedMonoMs = performance.now();
  const { cause, startPositionMs, durationMs, itemId } = asked;
  const decision = await requestPlaybackOfTheCore(
    api,
    await ownPlaybackAsked(
      { fileId, itemId, cause, startPositionMs, extras: pagesAskExtras },
      asked.playableFormats,
      { cause, durationMs },
    ),
    asked.signal,
  );
  noteDecisionTimes(
    decision.mediaToken,
    { askedMs: askedMonoMs, decidedMs: performance.now() },
    { isWarmUp: isWarmUpCause(cause) },
  );
  return decision;
}

const msPerSecond = 1000;

/** Asks for the chunks a playback answered with playlists loads first from positionSeconds (askStartAhead). */
export type AskAhead = typeof askStartAhead;

/**
 * Whether a playback asked for cause is a warm-up, asked ahead of a start it may become: a film
 * page's or a press's (Watching.warmUp), or the next episode's as Up next shows (warmUpNext).
 */
function isWarmUpCause(cause: StartCause): boolean {
  return cause === "filmPage" || cause === "upNext";
}

// How long a film page's decision may wait for its Play page before a new one is asked for: the
// SDK's, which a Google Cast receiver's warmed next episode keeps to as well.
export { warmUpKeptMs } from "@orpheum/sdk/warm-up";

/** A hidden player filling a film's first buffer on its page (D260 §3). */
export interface Preload {
  /** The BANDWIDTH of the quality its stepping settled on so far; undefined before it loads one. */
  readonly settledAtBitsPerSecond: () => number | undefined;
  /** Its player's last steps (diagnosisOf), for the playback's startup report; undefined for none. */
  readonly steps: () => string | undefined;
  readonly stop: () => void;
}

/**
 * How far ahead a film page's hidden player loads: its first buffer, the first chunk or few of its
 * film (one to five, by where its keyframes fall: one where its chunks are 10 s, D414 §5), not the
 * half minute hls.js loads by itself. Three or more chunks of a film's
 * own picture, 12 MB of a film's, held a phone's link after its person had moved on (2026-10-07).
 */
const preloadAheadSeconds = 10;

/**
 * The browser's key that, set to "1", starts each film on its own picture with no film page preload
 * (see startsOnFilmsPicture). Set in the console:
 * localStorage.setItem("orpheum.debug.shouldStartOnFilmsPicture", "1").
 */
export const shouldStartOnFilmsPictureKey = "orpheum.debug.shouldStartOnFilmsPicture";

/**
 * Whether this browser is set to start each film on its own picture, the ladder's top, from the Play
 * page itself: a debugging aid, so the Play page's player meets what the browser cannot play there
 * and not the film page's preload, which met it first and stepped down out of sight (the owner's
 * test of Firefox on macOS, 2026-10-18).
 */
function startsOnFilmsPicture(): boolean {
  return isFlagOn(shouldStartOnFilmsPictureKey, browserStorage());
}

/** The start rate that puts a player on a ladder's top quality. */
const topOfTheLadderKbps = Number.MAX_SAFE_INTEGER;

/**
 * The ladder offers whose start the page chose itself, a warm-up's settled quality or the ladder's
 * top (startsOnFilmsPicture), which the player starts from as given; every other playback's own
 * offer the player starts by the link it remembers (D381).
 */
const startsThePageChose = new WeakSet<object>();

/** offer with the start the page chose, startBitRateKbps, kept as the page's (isStartThePages). */
function withThePagesStart(offer: LadderOffer, startBitRateKbps: number): LadderOffer {
  const chosen = { ...offer, startBitRateKbps };
  startsThePageChose.add(chosen);
  return chosen;
}

/** Whether offer's start is one the page chose itself, which the player starts from as given. */
export function isStartThePages(offer: object): boolean {
  return startsThePageChose.has(offer);
}

/** answered, started at its ladder's top where this browser is set to (startsOnFilmsPicture). */
function startedAsThisBrowserStarts(answered: PlaybackDecision): PlaybackDecision {
  return answered.onLadder !== undefined && startsOnFilmsPicture()
    ? { ...answered, onLadder: withThePagesStart(answered.onLadder, topOfTheLadderKbps) }
    : answered;
}

/** Starts a Preload of the film's ladder from where its playback resumes. */
export type StartPreload = (offer: LadderOffer, positionMs: number) => Preload;

/**
 * What a hidden preload starts its player with: offer's start from positionMs, by start (moving-down.ts,
 * imported with the player as the preload starts), loading no further ahead than a preload does.
 */
export function preloadOptionsOf(
  offer: LadderOffer,
  positionMs: number,
  start: typeof startOn,
): Parameters<typeof playChunked>[2] {
  return {
    onFailed: () => undefined,
    // A playback's own start, as the Play page's player starts it (D381).
    ...start({ ...offer, shouldStartByRememberedLink: !isStartThePages(offer) }, positionMs),
    monotonicMs,
    loadsAheadAtMostSeconds: preloadAheadSeconds,
    loadedPlaylists: offer.playlists, // the start's playlists, which hls.js need not ask for (D502 §3)
    fetch: ownMediaLoadsSender(), // by the page's own path, past the service worker (D627 §4)
    dataCapKbps: deviceDataCapKbps, // its first chunks within this device's cap (D488)
  };
}

/**
 * A Preload in a muted video the page never shows: hls.js loads the first buffer from the offered
 * quality and steps down by itself if the link cannot fill it, and the chunks it loads are kept by
 * the browser for the Play page's player. One that fails is the Play page's to try again. The player
 * and its start (moving-down.ts, which reads the player) are imported as the preload starts, not
 * with the film's page: imported with it, the title and series
 * pages drew only once hls.js had loaded and compiled (the web client's architecture audit of
 * 2026-11-10, Playback 2). The Play page's code, hls.js with it, is warmed apart (warm-play.ts).
 */
const preloadInHiddenVideo: StartPreload = (offer, positionMs) => {
  const video = document.createElement("video");
  video.muted = true;
  video.hidden = true;
  video.playsInline = true;
  document.body.append(video);
  let playback: ChunkedPlayback | undefined = undefined;
  let stepsOf: (() => string | undefined) | undefined = undefined;
  let isStopped = false;
  Promise.all([import("@orpheum/player"), import("./moving-down.ts")]).then(
    ([{ diagnosisOf, playChunked }, { startOn }]) => {
      if (isStopped) {
        return;
      }
      playback = playChunked(video, offer.url, preloadOptionsOf(offer, positionMs, startOn));
      stepsOf = () => diagnosisOf(video)?.steps;
    },
    // A player that did not load preloads nothing: the Play page loads it again as it shows.
    () => undefined,
  );
  return {
    settledAtBitsPerSecond: () => playback?.settledAtBitsPerSecond(),
    steps: () => stepsOf?.(),
    stop: () => {
      isStopped = true;
      playback?.destroy();
      video.remove();
    },
  };
};

/**
 * The film a person is watching in this tab, and the playbacks asked for it, which the server keeps
 * working on until the person shows they want another film (D258 §2): opening another film's page,
 * or playing another. Going from the player back to the film's page, or anywhere else, keeps it
 * (the owner, 2026-10-07: "Until the user signals intent to watch a different video, we should keep
 * data").
 *
 * A film's page warms it up (D258 §1): it asks how the film plays at once, so the server starts its
 * chunks, and the Play page takes that decision instead of asking again. A film
 * on its ladder is preloaded too, where its media do not go over WebRTC, and the Play page's player
 * starts at the quality the preload settled on, its chunks already in the browser (D260 §3).
 */
export class Watching {
  private fileId: number | undefined;
  // The playbacks asked for the film, by their media tokens, which a move to another lets go of.
  private readonly tokens = new Set<string>();
  // The film page's decision, until the Play page takes it, and when it was asked for.
  private warm: Warm | undefined;
  // When the Play page last asked how the film watched plays (decide), on nowMs's clock.
  private decidedMs: number | undefined;
  // The next episode's warm-up, asked as Up next shows, kept beside the film watched until it is.
  private readonly next: NextWarmUp<PlaybackDecision>;

  constructor(
    private readonly api: Api,
    private readonly nowMs: () => number = () => performance.now(),
    private readonly starting: {
      readonly preload?: StartPreload;
      /** Asks for a playback's first chunks as it is answered (D627). */
      readonly askAhead?: AskAhead;
    } = {},
  ) {
    this.next = new NextWarmUp({
      leave: (token) => {
        this.leave(token);
      },
      nowMs,
    });
  }

  /**
   * A film's page was opened: the film is warmed up, and any other one let go of. Its preload is
   * started only where the media do not go over WebRTC, as isOverWebrtc says once the decision is
   * in: there the service worker builds each chunk's answer from the page's transport and the
   * browser's HTTP cache keeps none, so the Play page loaded every chunk of the preload again, ~10 s
   * of film twice over the same link while the person waited (D260 §3's revision of 2026-10-28; the
   * efficiency audit's finding 1). The decision is taken all the same, so the server's chunks start.
   */
  warmUp(
    fileId: number,
    playableFormats: PlayableFormats,
    asked: {
      /** Whether the media go over WebRTC, known once the decision is in. */
      readonly isOverWebrtc?: () => boolean;
      /** The title the file plays as, the one it was opened from (B0 question 20). */
      readonly itemId?: number | undefined;
      /**
       * When the press that asks it was made, on nowMs's clock, where it is a press's warm-up
       * (warm-on-press.ts), which comes once the press's code has loaded.
       */
      readonly pressedMonoMs?: number | undefined;
      /**
       * Where the press's Play starts, where its link says one: Next up's from 0:00 (D743 §4).
       * Undefined where the film resumes, as a film's page's warm-up does.
       */
      readonly startPositionMs?: number | undefined;
    } = {},
  ): void {
    const { isOverWebrtc = () => false, itemId, pressedMonoMs, startPositionMs } = asked;
    // A press's warm-up come after the Play page it opened asked its own: it would ask again, and
    // preload in a hidden video beside the film playing to its end (together.spec.ts's flake).
    if (this.isDecidedSince(fileId, pressedMonoMs)) {
      return;
    }
    this.watch(fileId);
    // Warmed already: on this film's page, or as Up next showed it (warmUpNext).
    if (this.warm !== undefined) {
      return;
    }
    // A press's warm-up plays: its first chunks are asked as it is answered (D627). A page's may not.
    const decision = this.ask(
      fileId,
      { playableFormats, cause: "filmPage", itemId, startPositionMs },
      pressedMonoMs !== undefined,
    );
    const warm: Warm = {
      decision,
      askedMs: this.nowMs(),
      preload: undefined,
      itemId,
      startPositionMs,
    };
    this.warm = warm;
    decision.then(
      (decided) => {
        // Not once the Play page took it, or another film was chosen.
        if (
          this.warm === warm &&
          decided.onLadder !== undefined &&
          !startsOnFilmsPicture() &&
          !isOverWebrtc()
        ) {
          warm.preload = (this.starting.preload ?? preloadInHiddenVideo)(
            decided.onLadder,
            startPositionMs ?? decided.resumePositionMs,
          );
        }
      },
      // A warm-up that fails is the Play page's to ask again; nothing waits on it here.
      () => undefined,
    );
  }

  /**
   * Up next shows fileId, the film that plays after the one watched: its decision is asked, as a
   * film's page asks its own (warmUp), so the server starts its chunks, while the film watched keeps
   * its playbacks. warmUp would make fileId the film watched, letting go of the playing film's
   * playbacks, whose runs stop at once, in its last half minute (the owner's request, 2026-11-11).
   * Nothing is preloaded, on any transport: a hidden player beside the film playing could take a
   * television's hardware decoder from it (the owner, 2026-11-12, "Decision only while playing").
   * It is asked from 0:00, where Up next plays it (up-next.tsx, the owner, 2026-12-04). Once fileId
   * is watched, at its Play page or its own page, it plays on this decision; another film chosen
   * lets go of it, as of any warm-up, and a later next replaces it, so at most one is kept.
   */
  warmUpNext(fileId: number, playableFormats: PlayableFormats, itemId?: number): void {
    if (this.fileId === fileId) {
      return;
    }
    this.next.warm(fileId, itemId, () =>
      requestPlayback(this.api, fileId, {
        playableFormats,
        cause: "upNext",
        itemId,
        startPositionMs: nextStartPositionMs,
      }).then(startedAsThisBrowserStarts),
    );
  }

  /**
   * The Play page asks how the film plays: the film page's decision when it is fresh and on the
   * film's ladder, else a new one, since the warm-up read the keyframes of a film not cut yet and it
   * may be on its ladder now (D260 §1). Another film being watched is let go of first. Where asked
   * says where the page starts the playback, each request says so (StartAsked), and a warm-up, made
   * and preloaded for where the film resumes, is let go of for a new one asked from there: a Play
   * here mid-film took the warm-up's, which the server never heard of, and played from 0:00
   * (staging, 2026-10-27). The next episode's warm-up, asked from 0:00 and preloading nothing, is
   * kept for a Play from there, as Up next plays it. A warm-up asked as another title than the Play
   * page plays the file as is let go of too: its playback is named as that title (B0 question 20).
   */
  decide(
    fileId: number,
    playableFormats: PlayableFormats,
    asked: StartAsked = { cause: "playPage" },
  ): Promise<PlaybackDecision> {
    this.watch(fileId);
    this.decidedMs = this.nowMs();
    const warm = this.warm;
    this.warm = undefined;
    const { startPositionMs, itemId } = asked;
    if (warm === undefined) {
      return this.ask(fileId, { playableFormats, ...asked });
    }
    if (
      (startPositionMs !== undefined && startPositionMs !== warm.startPositionMs) ||
      warm.itemId !== itemId
    ) {
      this.letGoOf(warm);
      return this.ask(fileId, { playableFormats, ...asked });
    }
    // Its start is timed from Play, not from opening the page: what the person waits for.
    const pressedMonoMs = performance.now();
    return playOnWarmUp(warm, {
      nowMs: this.nowMs(),
      askAgain: (cause) => this.ask(fileId, { playableFormats, ...asked, cause }),
      stale: () => {
        warm.preload?.stop();
      },
      offLadder: (decision) => {
        warm.preload?.stop();
        // The warm-up's playback is let go of: the server worked on both (the M4 closing audit).
        this.tokens.delete(decision.mediaToken);
        this.leave(decision.mediaToken);
      },
      played: (decision) => {
        const settledAtBitsPerSecond = warm.preload?.settledAtBitsPerSecond();
        const preloadSteps = warm.preload?.steps();
        if (warm.preload === undefined) {
          this.askFirstChunksAhead(decision, startPositionMs); // a page's warm-up, played now
        }
        warm.preload?.stop();
        noteDecisionTimes(decision.mediaToken, {
          askedMs: pressedMonoMs,
          decidedMs: performance.now(),
          preloadSteps,
        });
        return settledAtBitsPerSecond === undefined || decision.onLadder === undefined
          ? decision
          : {
              ...decision,
              onLadder: withThePagesStart(
                decision.onLadder,
                Math.ceil(settledAtBitsPerSecond / 1000),
              ),
            };
      },
    });
  }

  /**
   * The film fileId plays on a cast's receiver, not here (D364 §3): its film page's warm-up, which
   * this device will not take, is let go of, its preload and its playback. A preload left behind
   * kept its hidden video and its chunks on the sender for half an hour (the cast test, 2026-10-27).
   */
  sentAway(fileId: number): void {
    const warm = this.warm;
    if (this.fileId !== fileId || warm === undefined) {
      return;
    }
    this.warm = undefined;
    this.letGoOf(warm);
  }

  /** Whether the Play page asked how fileId, the film watched, plays at or after sinceMs. */
  private isDecidedSince(fileId: number, sinceMs: number | undefined): boolean {
    return (
      sinceMs !== undefined &&
      this.fileId === fileId &&
      this.decidedMs !== undefined &&
      this.decidedMs >= sinceMs
    );
  }

  /**
   * Asks for the chunks a playback answered on its film's ladder loads first, the moment its page
   * knows it plays, for its player to take (D627): from where the page starts it, where it said,
   * else where it resumes.
   */
  private askFirstChunksAhead(
    decision: PlaybackDecision,
    startPositionMs: number | undefined,
  ): void {
    const playlists = decision.onLadder?.playlists;
    if (playlists !== undefined) {
      // By the page's own path where it carries its media: past the service worker, which asks the
      // page for each load again, and is answered only once the Play page has drawn.
      (this.starting.askAhead ?? askStartAhead)(
        playlists,
        (startPositionMs ?? decision.resumePositionMs) / msPerSecond,
        { fetch: ownMediaLoadsSender() },
      );
    }
  }

  /**
   * Asks how fileId plays, and for its first chunks as it is answered where isPlayed: every ask but
   * a page's warm-up, which its person may not play.
   */
  private async ask(
    fileId: number,
    asked: StartAsked & { readonly playableFormats: PlayableFormats },
    isPlayed = true,
  ): Promise<PlaybackDecision> {
    const decision = startedAsThisBrowserStarts(await requestPlayback(this.api, fileId, asked));
    if (asked.signal?.aborted === true) {
      // Answered after it was given up, its page gone or asked again at Try again: the server made it
      // all the same, and nothing will play it, so it is let go of as left, its film's work keeping
      // its priority for the ask that may follow; else it would run on, kept here, until another
      // film is watched.
      leavePlayback(this.api, decision.mediaToken, "left");
      asked.signal.throwIfAborted();
    }
    if (this.fileId === fileId) {
      this.tokens.add(decision.mediaToken);
      if (isPlayed) {
        this.askFirstChunksAhead(decision, asked.startPositionMs);
      }
    } else {
      // Another film was chosen while this one was asked for.
      this.leave(decision.mediaToken);
    }
    return decision;
  }

  /** Lets go of a warm-up the Play page does not take: its preload, and its playback once decided. */
  private letGoOf(warm: Warm): void {
    warm.preload?.stop();
    warm.decision.then(
      (decision) => {
        this.tokens.delete(decision.mediaToken);
        this.leave(decision.mediaToken);
      },
      () => undefined,
    );
  }

  /**
   * Makes fileId the film watched, letting go of the playbacks of the one before; the next
   * episode's warm-up becomes fileId's own where it is fileId's, and is let go of otherwise.
   */
  private watch(fileId: number): void {
    if (this.fileId === fileId) {
      return;
    }
    for (const token of this.tokens) {
      this.leave(token);
    }
    this.tokens.clear();
    this.warm?.preload?.stop();
    this.warm = undefined;
    this.decidedMs = undefined;
    this.fileId = fileId;
    const next = this.next.take(fileId);
    if (next === undefined) {
      return;
    }
    this.warm = { ...next, preload: undefined, startPositionMs: nextStartPositionMs };
    next.decision.then(
      (decided) => {
        if (this.fileId === fileId) {
          this.tokens.add(decided.mediaToken);
        } else {
          this.leave(decided.mediaToken); // another film watched while it was asked for
        }
      },
      () => undefined,
    );
  }

  private leave(token: string): void {
    // Every leave here is for another film, or another playback of this one: its runs stop at once.
    leavePlayback(this.api, token, "replaced");
  }
}

/**
 * A film page's decision, until the Play page takes it, when it was asked for, its preload, the
 * title it was asked as (StartAsked's itemId), and where it was asked to start: undefined where the
 * film resumes, a film page's, nextStartPositionMs for the next episode's, or where a press's Play starts.
 */
interface Warm extends WarmUp<PlaybackDecision> {
  preload: Preload | undefined;
  readonly startPositionMs?: number | undefined;
}

/** Where the next episode warmed up as Up next shows is asked to start: where Up next plays it. */
const nextStartPositionMs = 0;

const watchingByApi = new WeakMap<Api, Watching>();

/** The tab's Watching, one per API client, so each test's is its own. */
export function watchingOf(api: Api): Watching {
  let watching = watchingByApi.get(api);
  if (watching === undefined) {
    watching = new Watching(api);
    watchingByApi.set(api, watching);
  }
  return watching;
}

/**
 * The tab's Watching for the server's client the page is given (watchingOf), for a view that has a
 * film warmed up or let go of without holding the client itself (D647).
 */
export function useWatching(): Watching {
  const { api } = useServices();
  return watchingOf(api);
}
