// SPDX-License-Identifier: MPL-2.0

import type Hls from "hls.js";
import type { HlsConfig } from "hls.js";
import { stepDownForeseer } from "@orpheum/sdk/step-down-foresight";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { SoundShift } from "./audio-shift.ts";

import { isFollowingAGroup } from "@orpheum/sdk/following-a-group";
import { mediaCarrierOf } from "@orpheum/sdk/media-carrier";
import type { CannotKeepUp } from "@orpheum/sdk/together";
import { groupJumpedEvent } from "@orpheum/sdk/together-player-events";
import { isVoiceLive } from "@orpheum/sdk/voice-live";

import { fromCacheBy } from "./cache-hit.ts";
import { FirstPieces } from "./first-piece.ts";
import { recoverFromDecodingErrors } from "./decode-recovery.ts";
import { tooEarlyStatus, type PlaybackFailed } from "./failure.ts";
import { ChunkErrorController, chunkLoadPolicy } from "./chunk-load-policy.ts";
import { orpheumAbr, type OrpheumAbr } from "./abr-controller.ts";
import type { ChoiceWhy, ChoosingOptions } from "./abr-options.ts";
import { diagnose, diagnosisOf, samplesNoter, stepAndLinkNoter } from "./diagnosis.ts";
import { followChunksForFreezes } from "./picture-freeze.ts";
import { loadOnAfterFailures } from "./load-again.ts";
import { fetchLoader, type RequestSetup } from "./fetch-loader.ts";
import type { StartingPlaylists } from "./loaded-playlists.ts";
import { chunkedHls } from "./chunk-hls.ts";
import { stopsAsAirPlayTakesOver, type OffersAirPlay } from "./airplay-hls.ts";
import { noLinkWaitWatch, type LinkWaitWatch } from "./link-wait.ts";
import {
  failOnFatal,
  hlsMethod,
  hlsSupport,
  markSeeks,
  obeyGroupLoading,
  soughtHeader,
  playNative,
  startAndKeepAudio,
  tellLoading,
  tellOwnMoves,
  type HlsPlayback,
  type LoadingHls,
} from "./hls.ts";
import {
  deviceFactsOf,
  keepForwardBuffer,
  keptBehindSeconds,
  loadsAheadBelowTopSeconds,
  pictureRoomOf,
  type AheadOutages,
  type ForwardBuffer,
} from "./forward-buffer.ts";
import type { LinkOutages } from "./link-outage.ts";
import {
  longTasksOf,
  watchMainThread,
  type LongTasks,
  type WatchedFilm,
  type WatchedHls,
} from "./main-thread.ts";
import { tellNextChunkLoad } from "./next-chunk.ts";
import { skipChunksNotMade } from "./skip-unmade.ts";
import { watchStalls, type WatchedMedia } from "./stalls.ts";
import { attachedStartingItself, insideItsChunkSeconds } from "./starts-itself.ts";
import { endAtTheLastFrame } from "./end-of-stream.ts";
import { stepOverHoles } from "./holes.ts";
import { tellOfferedRungs } from "./offered-rungs.ts";
import { steadinessNoter } from "./steadiness.ts";
import { linkNoter, linkSpreadNoter, type RememberedLink } from "./link-estimate.ts";
import { stepUpHeadroom } from "./step-up.ts";
import { bufferRoomOf, type PictureRoom } from "./picture-room.ts";

export { keptBehindSeconds };

/**
 * The event a chunked playback's video is sent when it gives up a quality as one this device
 * cannot play, its detail an UnplayableQuality, for the play report to tell the core (D266).
 */
export const playerFoundUnplayableEvent = "orpheumplayerfoundunplayable";

/** A quality given up as unplayable here: its BANDWIDTH, in kbit/s, and where the video stood. */
export interface UnplayableQuality {
  readonly qualityKbps: number;
  readonly positionMs: number;
  /** Whether it was the film's own picture, offered then to none of the device's later playbacks of the film. */
  readonly isFilmsOwnPicture?: boolean;
  /**
   * The video as it was when the quality was given up, before its decoding was built anew: its
   * readyState, whether it was paused, what its picture's and sound's buffers held, and its last
   * error. A stall reported after showed only the rebuilt pipeline refilling (D266).
   */
  readonly readyState?: number;
  readonly isPaused?: boolean;
  readonly videoBuffered?: string;
  readonly audioBuffered?: string;
  readonly lastError?: string;
}

/** An event's UnplayableQuality, or undefined when it carries none. */
export function unplayableOf(event: Event): UnplayableQuality | undefined {
  if (!(event instanceof CustomEvent)) {
    return undefined;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return undefined;
  }
  const fields = Object.fromEntries(Object.entries(detail));
  const { qualityKbps, positionMs, readyState, isPaused, isFilmsOwnPicture } = fields;
  if (typeof qualityKbps !== "number" || typeof positionMs !== "number") {
    return undefined;
  }
  const text = (key: string): Readonly<Record<string, string>> =>
    typeof fields[key] === "string" ? { [key]: fields[key] } : {};
  return {
    qualityKbps,
    positionMs,
    ...(typeof readyState === "number" ? { readyState } : {}),
    ...(typeof isPaused === "boolean" ? { isPaused } : {}),
    ...(typeof isFilmsOwnPicture === "boolean" ? { isFilmsOwnPicture } : {}),
    ...text("videoBuffered"),
    ...text("audioBuffered"),
    ...text("lastError"),
  };
}

/**
 * Sends video a playerFoundUnplayableEvent for each quality given up, with the video as it was,
 * read before its decoding is built anew, which empties every buffer (D266).
 */
export function sendUnplayable(
  video: Pick<HTMLVideoElement, "readyState" | "paused" | "error" | "dispatchEvent">,
): (unplayable: {
  readonly qualityKbps: number;
  readonly positionMs: number;
  readonly isFilmsOwnPicture: boolean;
}) => void {
  return (unplayable) => {
    const found: UnplayableQuality = {
      ...unplayable,
      readyState: video.readyState,
      isPaused: video.paused,
      ...diagnosisOf(video),
    };
    video.dispatchEvent(new CustomEvent(playerFoundUnplayableEvent, { detail: found }));
  };
}

/** The header the server's answer says the highest rate it lets the player load in: the core's CeilingHeader (D286 §5). */
export const ceilingHeader = "Orpheum-Ceiling-Kbps";

const httpOk = 200;

/** The ceiling a header says, in kbit/s, or undefined where it says none or nonsense. */
function ceilingOf(header: string | null): number | undefined {
  const kbps = Number(header ?? "");
  return header !== null && Number.isInteger(kbps) && kbps > 0 ? kbps : undefined;
}

/** The header a download asks the server to pace it in: the core's PaceHeader (D262 §2). */
export const paceHeader = "Orpheum-Pace-Kbps";

/**
 * A quality hls.js plays, as the playlist says: its peak bit rate, by which the start is chosen and
 * a voice's pace set, its average, the sound's included, by which the bitrate controller weighs
 * the link (D265), and its picture's height.
 */
export interface PlayedLevel {
  readonly bitrate: number;
  readonly averageBitrate: number;
  readonly height: number;
}

/**
 * Whether a stall now is beyond the link, with both numbers: one at the lowest quality, on a link
 * measured below stepUpHeadroom times what it needs, or not measured at all (D247 §8). A stall on
 * a link measured well above the lowest is something else's doing, and no quality answers it: a
 * player on a 98 Mbit/s link, held behind its Watch Together group at the 892 kbit/s quality, was
 * told its link could not keep up (staging, 2026-10-06).
 */
export function beyondTheLink(
  hls: { readonly levels: readonly PlayedLevel[]; readonly currentLevel: number },
  linkKbps: number | undefined,
): CannotKeepUp | undefined {
  const lowest = hls.levels[0];
  if (hls.currentLevel !== 0 || lowest === undefined) {
    return undefined;
  }
  const lowestKbps = lowest.averageBitrate / 1000;
  if (linkKbps !== undefined && linkKbps >= stepUpHeadroom * lowestKbps) {
    return undefined;
  }
  return { linkKbps, lowestKbps };
}

/**
 * Whether a playback loads its lowest quality, the lowest its bitrate controller may choose
 * (minAutoLevel), no lower one left to try (D506 §3): the quality it loads, not the one playing,
 * which a film waiting at its start has none of yet. Not before it loads one.
 */
export function isAtLowestRung(hls: {
  readonly levels: readonly unknown[];
  readonly loadLevel: number;
  readonly minAutoLevel: number;
}): boolean {
  return hls.levels.length > 0 && hls.loadLevel >= 0 && hls.loadLevel <= hls.minAutoLevel;
}

/**
 * The BANDWIDTH of the quality a playback last loaded a chunk of, where its stepping has settled so
 * far: a player made after it starts there (D260 §3). Undefined before it loads one.
 */
export function settledAtBitsPerSecond(hls: {
  readonly levels: readonly PlayedLevel[];
  readonly loadLevel: number;
}): number | undefined {
  return hls.levels[hls.loadLevel]?.bitrate;
}

/** A chunked playback: an HLS playback that says which quality plays and how fast its link is. */
export interface ChunkedPlayback extends HlsPlayback {
  /** The quality playing, or undefined before one plays or where the browser chooses itself. */
  readonly playing: () => PlayedLevel | undefined;
  /** settledAtBitsPerSecond, or undefined where the browser chooses itself. */
  readonly settledAtBitsPerSecond: () => number | undefined;
  /** Whether a stall now is beyond the link, with both numbers (beyondTheLink, D247 §8). */
  readonly beyondTheLink: () => CannotKeepUp | undefined;
  /** Whether it loads its lowest quality (isAtLowestRung, D506 §3); never where the browser chooses itself. */
  readonly isAtLowestRung: () => boolean;
  /**
   * Whether its buffer is full (ForwardBuffer.isFull); never where the browser loads by itself and
   * says nothing of its target (D501 §1).
   */
  readonly isAheadFull: () => boolean;
  /**
   * Watches a wait for data from now, its picture and sound chunks as they come over the link, for
   * the page's bar under its spinner (LinkWaits, the owner, 2026-11-17); a watch of nothing where
   * the browser loads by itself.
   */
  readonly watchLinkWait: () => LinkWaitWatch;
}

/**
 * What each of a chunked playback's requests carries: the pace it asks of the server, whether a
 * seek took it there, and the Authorization of a page with no media cookie; its first piece
 * followed, and the server's ceiling heard from each answer that came.
 */
function requestSetupOf(options: {
  readonly paceKbps?: () => number | undefined;
  readonly isSought?: () => boolean;
  readonly onCeiling?: (kbps: number | undefined) => void;
  readonly authorization?: string | undefined;
  readonly firstPieces?: FirstPieces;
}): RequestSetup {
  return {
    headersOf: () => {
      const headers: [string, string][] = [];
      const kbps = options.paceKbps?.();
      if (kbps !== undefined) {
        headers.push([paceHeader, String(kbps)]);
      }
      if (options.isSought?.() === true) {
        headers.push([soughtHeader, "true"]);
      }
      if (options.authorization !== undefined) {
        headers.push(["Authorization", options.authorization]);
      }
      return headers;
    },
    answered: (status, header) => {
      const ceiling = ceilingOf(header(ceilingHeader));
      // A 425 lowers it where it names one, never lifts it: the core moves a player down a quality at
      // once, its chunk's run slower than playback, and says the ceiling with the 425 (D662 §2).
      if (status === httpOk || (status === tooEarlyStatus && ceiling !== undefined)) {
        options.onCeiling?.(ceiling);
      }
    },
    follow: (request, url) => {
      options.firstPieces?.follow(request, url);
    },
  };
}

/**
 * hls.js's settings for a chunked playback from startPositionSeconds, loading ahead no further than
 * loadsAheadBelowTopSeconds, or loadsAheadAtMostSeconds where given, until its ForwardBuffer sets the target for
 * the quality it loads (forward-buffer-2026-10-29.md P1); hls.js's bytes never stretch it, as its
 * maxBufferSize of 60 MB did to ten minutes of 360p (staging, 2026-10-29). No probe of the lowest
 * quality first: its chunks are made on request, and only for a player that needs them.
 */
export function chunkedHlsConfig(options: {
  readonly startPositionSeconds: number;
  readonly loadsAheadAtMostSeconds?: number;
  /** The pace each download asks of the server, in kbit/s, or undefined for none (D262 §2). */
  readonly paceKbps?: () => number | undefined;
  /** Whether the video loads where a seek took it, which each request then says (markSeeks). */
  readonly isSought?: () => boolean;
  /** Told the server's ceiling, kbps, with each answer, undefined where it sets none (D286 §5). */
  readonly onCeiling?: (kbps: number | undefined) => void;
  /**
   * The Authorization each request carries, for a page with no media cookie on the core's origin:
   * the lab's cast receiver, handed its sender's sign-in (plans/tv-device-tests.md); none elsewhere.
   */
  readonly authorization?: string | undefined;
  /** Each load's first piece, followed on its request for the bitrate controller (D382 §2). */
  readonly firstPieces?: FirstPieces;
  /**
   * The fetch every load is made by (fetchLoader), for a page that reaches its core over a path of
   * its own: the lab's cast receiver over WebRTC, and a page under a discovery's loader, by its own
   * path past the service worker (D627 §4); the browser's XMLHttpRequest when absent.
   */
  readonly fetch?: FetchRequest | undefined;
}): Partial<HlsConfig> {
  const aheadAtStartSeconds = Math.min(
    loadsAheadBelowTopSeconds,
    options.loadsAheadAtMostSeconds ?? Number.POSITIVE_INFINITY,
  );
  const setup = requestSetupOf(options);
  const carried: Partial<HlsConfig> =
    options.fetch === undefined
      ? {
          xhrSetup: (xhr, url) => {
            setup.follow(xhr, url);
            xhr.addEventListener("load", () => {
              setup.answered(xhr.status, (name) => xhr.getResponseHeader(name));
            });
            for (const [name, value] of setup.headersOf()) {
              xhr.setRequestHeader(name, value);
            }
          },
        }
      : { loader: fetchLoader(options.fetch, setup) };
  return {
    ...carried,
    testBandwidth: false,
    capLevelToPlayerSize: false,
    startPosition: insideItsChunkSeconds(options.startPositionSeconds),
    backBufferLength: keptBehindSeconds,
    fragLoadPolicy: chunkLoadPolicy,
    errorController: ChunkErrorController, // a 425's chunk asked again on a flat wait (D623)
    maxBufferSize: 0,
    maxBufferLength: aheadAtStartSeconds,
    maxMaxBufferLength: aheadAtStartSeconds,
  };
}

/**
 * Does as the follower of its group says: loads as it says (obeyGroupLoading), and starts a jump of
 * its group on the common quality (groupJumpedEvent, D286 §3). Returns the stopping.
 */
function obeyGroup(
  hls: Hls,
  video: HTMLVideoElement,
  by: {
    readonly abr: { readonly choosing: () => { readonly groupJumped: () => void } | undefined };
    readonly ahead: ForwardBuffer;
  },
): () => void {
  const { abr } = by;
  const stopObeying = obeyGroupLoading(hls, video, by.ahead);
  const onGroupJumped = (): void => {
    abr.choosing()?.groupJumped();
  };
  video.addEventListener(groupJumpedEvent, onGroupJumped);
  return () => {
    stopObeying();
    video.removeEventListener(groupJumpedEvent, onGroupJumped);
  };
}

/**
 * Tells the bitrate controller of each of video's stalls (watchStalls, D247 §2): a drop, which it
 * weighs as a flaky link's sign and, while starting, lowers its ceiling for (D352 §1, §4); a slow
 * load is none while the chunk on its way waits on the core, which is making it. Returns the
 * stopping.
 */
export function tellStalls(
  video: WatchedMedia,
  choosing: () =>
    { readonly stalled: () => void; readonly isAwaitingTheCore: () => boolean } | undefined,
): () => void {
  return watchStalls(
    video,
    () => {
      choosing()?.stalled();
    },
    { isAwaitingTheCore: () => choosing()?.isAwaitingTheCore() ?? false },
  );
}

/**
 * What a playback's ForwardBuffer is given of its options: how far ahead it loads at most, and the
 * page's outages, read by its clock (undefined for none).
 */
function aheadOptionsOf(options: {
  readonly loadsAheadAtMostSeconds?: number;
  readonly outages?: LinkOutages | undefined;
  readonly monotonicMs: () => number;
}): { readonly atMostSeconds: number | undefined; readonly outages: AheadOutages | undefined } {
  const { outages, monotonicMs } = options;
  return {
    atMostSeconds: options.loadsAheadAtMostSeconds,
    outages: outages === undefined ? undefined : { memory: outages, monotonicMs },
  };
}

/**
 * What a chunked playback follows of its video once hls.js plays it: how far ahead it loads
 * (keepForwardBuffer, at most atMostSeconds where given, deeper after its link was out by outages, its top its controller's, its notes for the play
 * report), its group (obeyGroup), its sound's shift, its stalls (tellStalls), and its page's main
 * thread's stalls (watchMainThread, for the same notes), and its stall at the end, which it ends
 * (endAtTheLastFrame); and tells the video its film's rungs (tellOfferedRungs, D488). Returns each
 * stopping, and its forward buffer, which says whether it is full.
 */
function followAheadGroupSoundAndStalls(
  hls: Hls,
  video: HTMLVideoElement,
  by: {
    readonly abr: OrpheumAbr;
    readonly room: PictureRoom;
    readonly soundShift: SoundShift;
    readonly atMostSeconds: number | undefined;
    readonly outages: AheadOutages | undefined;
  },
): { readonly stops: readonly (() => void)[]; readonly ahead: ForwardBuffer } {
  const ahead = keepForwardBuffer(hls, {
    device: deviceFactsOf(globalThis.navigator),
    isTop: (level) => level >= (by.abr.choosing()?.topLevel() ?? Number.POSITIVE_INFINITY),
    note: linkNoter(video),
    atMostSeconds: by.atMostSeconds,
    room: bufferRoomOf(hls, by.room, by.abr.chosenLevel),
    outages: by.outages,
  });
  followChunksForFreezes(hls, video);
  const stops = [
    ahead.stop,
    tellOfferedRungs(hls, video),
    obeyGroup(hls, video, { abr: by.abr, ahead: ahead.buffer }),
    by.soundShift.attach(hls, video),
    tellStalls(video, by.abr.choosing),
    tellMainThreadStalls(hls, video, longTasksOf(globalThis)),
    endAtTheLastFrame(hls, video),
    stepOverHoles(video, linkNoter(video)),
  ];
  return { stops, ahead: ahead.buffer };
}

/**
 * Notes each stall of the page's main thread while video plays (watchMainThread), from the browser's
 * longTasks, or a timer where it reports none, with the link's notes, which the play report carries
 * and the core logs. Returns the stopping.
 */
export function tellMainThreadStalls(
  hls: WatchedHls,
  video: WatchedFilm,
  longTasks: LongTasks | undefined,
): () => void {
  return watchMainThread(hls, video, { note: linkNoter(video), longTasks });
}

/**
 * Tells video what a chunked playback's hls.js loads (tellLoading), each quality it begins with the
 * link as its own bitrate controller measured it, its confident estimate, and none before it has
 * (D352 §1): hls.js's estimate, which our controller samples only as it does, read as hls.js's
 * starting value, 5000 kb/s, on a Fire TV whose controller had measured nothing (the owner's cast,
 * staging, 2026-10-28); and why the controller chose it (whyChose), which a switch's line in the
 * core's log never said (the same Fire TV's film, 15:33). Returns that estimate, in kbit/s.
 */
export function tellChunkedLoading(
  hls: LoadingHls,
  video: Pick<EventTarget, "dispatchEvent">,
  choosing: () =>
    | {
        readonly linkKbps: () => number | undefined;
        readonly whyChose: (level: number) => ChoiceWhy | undefined;
      }
    | undefined,
): () => number | undefined {
  const linkKbps = (): number | undefined => choosing()?.linkKbps();
  tellLoading(hls, video, { linkKbps, whyChose: (level) => choosing()?.whyChose(level) });
  return linkKbps;
}

/** abr's choosing as tellChunkedLoading reads it, why it chose a quality its step-down's where it stepped. */
function choosingOf(
  abr: OrpheumAbr,
):
  | { readonly linkKbps: () => number | undefined; readonly whyChose: OrpheumAbr["whyChose"] }
  | undefined {
  const choosing = abr.choosing();
  return choosing && { linkKbps: () => choosing.linkKbps(), whyChose: abr.whyChose };
}

type Qualities = "playing" | "settledAtBitsPerSecond" | "beyondTheLink" | "isAtLowestRung";

/**
 * What a chunked playback hls.js plays says of its Qualities as it plays, read from hls: the one
 * playing, where its stepping settled, whether a stall is beyond the link linkKbps measures, and
 * whether it loads its lowest.
 */
function qualitiesOf(
  hls: Hls,
  linkKbps: () => number | undefined,
): Pick<ChunkedPlayback, Qualities> {
  return {
    playing: () => hls.levels[hls.currentLevel],
    settledAtBitsPerSecond: () => settledAtBitsPerSecond(hls),
    beyondTheLink: () => beyondTheLink(hls, linkKbps()),
    isAtLowestRung: () => isAtLowestRung(hls),
  };
}

/**
 * Plays url with the element's own HLS where the page has no MSE, knowing nothing of its qualities,
 * or fails as unsupported where it has neither; undefined where hls.js plays it.
 */
function playWithoutHlsJs(
  video: HTMLVideoElement,
  url: string,
  onFailed: PlaybackFailed,
): ChunkedPlayback | undefined {
  const method = hlsMethod(hlsSupport(video));
  const unknowing = {
    playing: () => undefined,
    settledAtBitsPerSecond: () => undefined,
    estimateKbps: () => undefined,
    beyondTheLink: () => undefined,
    isAtLowestRung: () => false,
    isAheadFull: () => false,
    watchLinkWait: () => noLinkWaitWatch,
  };
  if (method === "native") {
    return { ...playNative(video, url), ...unknowing };
  }
  if (method === "none") {
    onFailed("hlsUnsupported");
    return {
      setAudioRendition: () => undefined,
      canSwitchSoundInPlace: false,
      destroy: () => undefined,
      ...unknowing,
    };
  }
  return undefined;
}

/**
 * The share of a measured link a quality may take, as an offer's percent says it; undefined, the
 * controller's starting share, where the offer says none.
 */
export function shareForQualityOf(linkSharePercent: number | undefined): number | undefined {
  return linkSharePercent !== undefined && linkSharePercent > 0
    ? linkSharePercent / 100
    : undefined;
}

/** The link a playback's offer says its device last measured on its network, as the offer says it. */
interface RememberedOffer {
  /**
   * Its speed, kbit/s (D257 §1), the spread of the natural logs of the samples it rested on, and how
   * many of the playback's own samples it counts as (bandwidth-sampling-2026-10-29.md P2); each
   * absent for none.
   */
  readonly rememberedLinkKbps?: number | undefined;
  readonly rememberedLinkSpread?: number | undefined;
  readonly rememberedLinkSamples?: number | undefined;
  /**
   * Whether its first quality is chosen from that link by the rule every later choice plays by
   * (D381), not from startBitRateKbps: a playback's own start on its ladder, which the page has not given
   * a start of its own, as a stalled player's lower quality or a warm-up's settled one.
   */
  readonly shouldStartByRememberedLink?: boolean | undefined;
  /**
   * Whether its node's speed held its start below its link, as its offer says: it then starts within
   * startBitRateKbps and jumps once to its link's quality (start-quality-by-node-speed.md §4; StartJump).
   */
  readonly isStartHeldByNodeSpeed?: boolean | undefined;
}

/** The prior an offer's remembered link gives the controller's estimate; undefined for none. */
function rememberedLinkOf(offer: RememberedOffer): RememberedLink | undefined {
  const { rememberedLinkKbps: kbps, rememberedLinkSamples: countsAsSamples } = offer;
  return kbps === undefined || countsAsSamples === undefined
    ? undefined
    : { kbps, logSpread: offer.rememberedLinkSpread, countsAsSamples };
}

/** Whether the browser says it is offline (navigator.onLine); never where it says nothing, as in Node. */
function isBrowserOffline(): boolean {
  const said: unknown = Reflect.get(globalThis.navigator, "onLine");
  return said === false;
}

/**
 * What the bitrate controller of video's chunked playback chooses by (D265): starting within
 * startBitRateKbps at the steadiness level its offer says (D352 Q2), giving way to live voice and to its
 * group, telling the page of a quality unplayable here (D266), and keeping each of its choices, with
 * why, among the video's steps, and its steadiness level and its link's spread for its play reports;
 * its estimate of the link starting from what its offer says its device remembers (P2); and telling
 * the page's outages, where given, each sign that its link was lost (D487); under the device's data
 * cap, where given (D488); and telling video each step-down for its memory it foresees (D532 §1).
 */
export function choosingOptionsOf(
  video: HTMLVideoElement,
  options: {
    readonly startBitRateKbps: number;
    readonly monotonicMs: () => number;
    readonly linkSharePercent?: number | undefined;
    readonly startSteadiness?: number | undefined;
    readonly outages?: LinkOutages | undefined;
  } & RememberedOffer &
    Pick<ChoosingOptions, "dataCapKbps">,
): ChoosingOptions {
  const { outages, monotonicMs } = options;
  return {
    dataCapKbps: options.dataCapKbps,
    linkLost:
      outages === undefined
        ? undefined
        : (why) => {
            outages.lost(why, monotonicMs());
          },
    startBitRateKbps: options.startBitRateKbps,
    shouldStartByRememberedLink: options.shouldStartByRememberedLink === true,
    isStartHeldByNodeSpeed: options.isStartHeldByNodeSpeed === true,
    shareForQuality: shareForQualityOf(options.linkSharePercent),
    startSteadiness: options.startSteadiness,
    rememberedLink: rememberedLinkOf(options),
    monotonicMs: options.monotonicMs,
    isVoiceLive,
    isInAGroup: isFollowingAGroup,
    isOffline: isBrowserOffline,
    fromCache: typeof performance === "undefined" ? () => undefined : fromCacheBy(performance),
    longTasks: longTasksOf(globalThis),
    onUnplayable: sendUnplayable(video),
    noteStep: stepAndLinkNoter(video, options.monotonicMs),
    foreseeStepDown: stepDownForeseer(video),
    noteSamples: samplesNoter(video),
    noteSteadiness: steadinessNoter(video),
    noteLinkSpread: linkSpreadNoter(video),
    noteLink: linkNoter(video),
    carrierOf: mediaCarrierOf,
  };
}

/**
 * Tells onFailed when the playback cannot go on (failOnFatal), what failed with it; asks a failed load
 * again (loadOnAfterFailures); recovers once from a decoding error, hls.js's or the video's, giving its
 * quality up at a second, the own picture at the video's first (recoverFromDecodingErrors); and
 * steps over a chunk the core cannot make (skipChunksNotMade), the film's own picture given up there
 * instead (D500 §2): each heard first, so failOnFatal passes it by. Returns the stopping.
 */
export function failOrLoadOn(
  hls: Hls,
  video: HTMLVideoElement,
  by: { readonly abr: OrpheumAbr; readonly onFailed: PlaybackFailed },
): () => void {
  const { abr, onFailed } = by;
  const stopLoadingOn = loadOnAfterFailures(hls, {
    askingAgain: () => abr.choosing()?.askingAgain(),
    note: linkNoter(video),
    carrierOf: mediaCarrierOf,
    page: typeof window === "undefined" ? undefined : window,
  });
  const stopRecoveringDecoding = recoverFromDecodingErrors(hls, {
    note: linkNoter(video),
    carrierOf: mediaCarrierOf,
    quality: abr.choosing,
    video,
  });
  const stopSkipping = skipChunksNotMade(hls, video, {
    note: linkNoter(video),
    quality: abr.choosing,
  });
  failOnFatal(hls, onFailed, mediaCarrierOf);
  return () => {
    stopLoadingOn();
    stopRecoveringDecoding();
    stopSkipping();
  };
}

/**
 * How hls.js switches a chunked playback's sound in place, starting with the audio rendition at
 * startIndex and keeping it (startAndKeepAudio), each choice noted among video's link notes.
 */
function switchingSoundInPlace(
  hls: Hls,
  startIndex: number | undefined,
  video: HTMLVideoElement,
): Pick<ChunkedPlayback, "setAudioRendition" | "canSwitchSoundInPlace"> {
  return {
    setAudioRendition: startAndKeepAudio(hls, startIndex, linkNoter(video)),
    canSwitchSoundInPlace: true,
  };
}

/** What each request of a playback asks and hears for its bitrate controller abr and seeks. */
function requestsFollowing(
  abr: OrpheumAbr,
  seeks: { readonly isSought: () => boolean },
): Pick<Parameters<typeof chunkedHlsConfig>[0], "paceKbps" | "isSought" | "onCeiling"> {
  return {
    paceKbps: () => abr.choosing()?.paceKbps(),
    isSought: seeks.isSought,
    onCeiling: (kbps) => {
      abr.choosing()?.obeyServer(kbps);
    },
  };
}

/**
 * Plays the chunked master playlist at url (D247 §10): with hls.js where the page has MSE, its
 * quality chosen by a bitrate controller of our own from startBitRateKbps (D265); else with the element's
 * own HLS, which adapts by itself.
 */
export function playChunked(
  video: HTMLVideoElement,
  url: string,
  options: {
    readonly onFailed: PlaybackFailed;
    readonly startBitRateKbps: number;
    /**
     * The share of a measured link, in percent, a quality may take, as the playback's offer says
     * (linkShareForQualityPercent); the starting 70% when absent or 0.
     */
    readonly linkSharePercent?: number | undefined;
    /**
     * The steadiness level it starts at, as the playback's offer says: the one its device last
     * ended at on its network (D352 Q2); 0 when absent.
     */
    readonly startSteadiness?: number | undefined;
    /** Where in the film it starts: where the player was when it stalled. */
    readonly startPositionSeconds: number;
    readonly startAudioRenditionIndex?: number;
    readonly monotonicMs: () => number;
    /**
     * How many seconds ahead it loads at most; its ForwardBuffer's alone when absent. A film page's
     * hidden player fills only its first buffer, so it does not hold a phone's link as one browses.
     */
    readonly loadsAheadAtMostSeconds?: number;
    /**
     * The page's outages during its films, by which it loads deeper ahead after its link was out
     * (pageLinkOutages, D487); absent, it never does, as a film page's hidden player and a lab's.
     */
    readonly outages?: LinkOutages | undefined;
    /** The Authorization each request carries, where the page has no media cookie (chunkedHlsConfig). */
    readonly authorization?: string | undefined;
    /** The fetch every load is made by, where the page gives one (chunkedHlsConfig). */
    readonly fetch?: FetchRequest | undefined;
    /**
     * The playlists the playback's start was answered with (its offer's playlists), handed hls.js
     * as loaded rather than asked for (D502 §3); none, hls.js asks for each.
     */
    readonly loadedPlaylists?: StartingPlaylists | undefined;
  } & RememberedOffer &
    OffersAirPlay &
    Pick<ChoosingOptions, "dataCapKbps">, // the device's data cap, read at each choice (D488)
): ChunkedPlayback {
  const withoutHlsJs = playWithoutHlsJs(video, url, options.onFailed);
  if (withoutHlsJs !== undefined) {
    return withoutHlsJs;
  }
  const firstPieces = new FirstPieces(() => performance.now()); // hls.js's clock for its loads
  const room = pictureRoomOf(deviceFactsOf(globalThis.navigator), linkNoter(video));
  const abr = orpheumAbr(
    { ...choosingOptionsOf(video, options), firstPieceOf: firstPieces.of },
    room,
  );
  const seeks = markSeeks(video);
  const requests = { ...options, ...requestsFollowing(abr, seeks), firstPieces };
  const parts = { soundShift: new SoundShift(), abr, requests: requestSetupOf(requests) };
  const { hls, readAhead, linkWaits } = chunkedHls(chunkedHlsConfig(requests), options, parts);
  const stopLoadingOn = failOrLoadOn(hls, video, { abr, onFailed: options.onFailed });
  diagnose(hls, video);
  const soundChoice = switchingSoundInPlace(hls, options.startAudioRenditionIndex, video);
  tellOwnMoves(hls, video);
  const linkKbps = tellChunkedLoading(hls, video, () => choosingOf(abr));
  const follow = { abr, room, soundShift: parts.soundShift, ...aheadOptionsOf(options) };
  const followed = followAheadGroupSoundAndStalls(hls, video, follow);
  const stops = [...followed.stops, seeks.stop, stopLoadingOn, readAhead.stop];
  stops.push(
    tellNextChunkLoad({ listing: hls, room }, video, () => abr.choosing()?.nextChunkLink()),
  );
  const stopListening = stopsAsAirPlayTakesOver({ hls, video }, options, stops);
  hls.loadSource(url);
  const detach = attachedStartingItself(hls, video, options.startPositionSeconds);
  return {
    ...soundChoice,
    destroy: () => {
      stopListening();
      detach();
    },
    ...qualitiesOf(hls, linkKbps),
    estimateKbps: linkKbps,
    isAheadFull: () => followed.ahead.isFull(),
    watchLinkWait: () => linkWaits.watch(),
  };
}
