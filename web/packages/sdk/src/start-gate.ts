// SPDX-License-Identifier: MPL-2.0

/**
 * The wait before a player that is not a follower plays: alone, a cast's receiver, a session's
 * leader. It starts, and plays on after a seek, only once what it has loaded ahead of where it is
 * outlasts loading its next chunk, with a margin (readyAheadOf, the rule a follower is ready by after
 * a seek; the owner, 2026-10-28), picture and sound both, the element's buffered being what the two
 * hold in common. The browser plays at canplay: a Fire TV's Silk resumed a series at
 * 1798.9 s with its first chunk loaded to 1800.47 s, played, ran dry 1.1 s in while the next chunk,
 * 10.4 s of film, took 2.3 s to come, and stalled (the owner's cast, staging, 2026-10-28;
 * idiosyncrasies.md). The wait comes before the play, never a play paused and played again: on Silk
 * each pause, play and seek costs a refill.
 */

import { readyAheadOf, type ReadyAhead } from "./ready-ahead.ts";
import {
  hasRefilled,
  playedAcrossHoleSeconds,
  loadedEndMs,
  networkIdle,
  type FollowedMedia,
} from "./together-media.ts";
import { playerLoadedChunkEvent, playerMovedItselfEvent } from "./together-player-events.ts";
import { HAVE_FUTURE_DATA } from "./media-element.ts";

/**
 * How often a waiting play looks again at what is loaded, in ms, beside the element's own events: a
 * chunk hls.js appends fires no progress in every browser. A justified constant: a quarter of a
 * second is too short to notice beside a chunk's load it waits on.
 */
export const startCheckEveryMs = 250;

/**
 * The event the start gate fires at its element as a play starts or stops waiting for enough to be
 * loaded ahead (StartGate.isWaiting): the film is meant to play and gets ready to, which its page
 * shows (the owner, 2026-11-15: a film waiting to start looked paused).
 */
export const startGateWaitChangedEvent = "orpheumstartgatewaitchanged";

/** The part of a video or audio element the start gate reads and plays. */
export type GatedMedia = Pick<
  FollowedMedia,
  | "currentTime"
  | "paused"
  | "ended"
  | "seeking"
  | "readyState"
  | "networkState"
  | "buffered"
  | "duration"
  | "play"
  | "pause"
  | "addEventListener"
  | "removeEventListener"
  | "dispatchEvent"
>;

/**
 * What a start's or a seek's play waited for: the film loaded ahead it was ready on, and the next
 * chunk's expected load it was to outlast, where its player said one.
 */
export interface StartWait {
  readonly waitedForAheadMs: number;
  readonly nextChunkLoadMs?: number;
  /** What the next chunk's expected load rested on; "none" where the wait was refillAheadMs. */
  readonly nextChunkLoadFrom: ReadyAhead["nextChunkLoadFrom"];
}

/** How much film is loaded ahead of where media is, in ms, read on across a hole hls.js steps over. */
export function loadedAheadMsOf(media: Pick<GatedMedia, "buffered" | "currentTime">): number {
  const endMs = loadedEndMs(atFirstLoaded(media));
  return endMs === undefined ? 0 : Math.max(0, Math.round(endMs - media.currentTime * 1000));
}

/**
 * How far before a stretch it loaded a starting player may stand and still start on it, in
 * seconds: a film's first picture is stamped a little after 0 (0.08 s on staging's films), so a film
 * started from its beginning stood before what it loaded, read nothing loaded, and its start's wait
 * never ended, a paused player stepping over no gap (season 2's first episode on the Mac and a film
 * on the Fire TV, staging, 2026-10-28). A justified constant: once playing, hls.js steps the video
 * onto its first loaded picture, as it did with the autoplay before this gate; half a second covers a
 * first picture held back by reordered frames. A follower steps onto it itself (playableAt).
 */
const startsBeforeFirstLoadedSeconds = 0.5;

/**
 * The parts of media hasRefilled reads, as from its first loaded picture where it stands just before
 * it: the browser counts the position in the gap as having no data there, which a playing video
 * leaves at once.
 */
function startingOnFirstLoaded(
  media: GatedMedia,
): Pick<GatedMedia, "readyState" | "networkState" | "buffered" | "currentTime" | "duration"> {
  const at = atFirstLoaded(media);
  const read = pickRefill(media);
  return at === media
    ? read
    : {
        ...read,
        currentTime: at.currentTime,
        readyState: Math.max(read.readyState, HAVE_FUTURE_DATA),
      };
}

/** The parts of media hasRefilled reads. */
function pickRefill(
  media: GatedMedia,
): Pick<GatedMedia, "readyState" | "networkState" | "buffered" | "currentTime" | "duration"> {
  return {
    readyState: media.readyState,
    networkState: media.networkState,
    buffered: media.buffered,
    currentTime: media.currentTime,
    duration: media.duration,
  };
}

/**
 * media as read from the first picture of the stretch loaded just ahead of it, where it stands in
 * the gap before one, else as it is: the film's first stretch, or the one a seek loaded beside what
 * was loaded before it. A seek far ahead on a television's cast stood a moment before its chunk's
 * first picture, read nothing loaded ahead, and its play waited for good, where the gate looked at
 * the film's first stretch alone (production, 2026-12-07).
 */
function atFirstLoaded(
  media: Pick<GatedMedia, "buffered" | "currentTime">,
): Pick<GatedMedia, "buffered" | "currentTime"> {
  const { buffered, currentTime } = media;
  for (let index = 0; index < buffered.length; index += 1) {
    if (currentTime <= buffered.end(index)) {
      const startSeconds = buffered.start(index);
      return currentTime < startSeconds &&
        startSeconds - currentTime <= startsBeforeFirstLoadedSeconds
        ? { buffered, currentTime: startSeconds }
        : media;
    }
  }
  return media;
}

/** The element's events at which a waiting play looks again. */
const lookAgainOn = [
  "progress",
  "loadeddata",
  "canplay",
  "canplaythrough",
  "seeked",
  "durationchange",
  "suspend",
  playerLoadedChunkEvent,
] as const;

/** A wait as its log says it, from what readyAheadOf said as it ended. */
function waitOf(ready: ReadyAhead): StartWait {
  const from = ready.nextChunkLoadFrom;
  return ready.nextChunkLoadMs === undefined
    ? { waitedForAheadMs: ready.aheadMs, nextChunkLoadFrom: from }
    : {
        waitedForAheadMs: ready.aheadMs,
        nextChunkLoadMs: ready.nextChunkLoadMs,
        nextChunkLoadFrom: from,
      };
}

/**
 * One element's wait before it plays (startGateOf). A page or a leader asks it to play; it plays at
 * once when enough is loaded ahead, else once it is. A playing element that seeks to where too little
 * is loaded is paused as it seeks, before it can play there, and played again once enough is.
 */
export class StartGate {
  readonly #media: GatedMedia;
  /** The play to make once enough is loaded; undefined while none waits. */
  #pending: (() => void) | undefined = undefined;
  /** The play the gate made last, which plays the element on after a seek it held. */
  #lastPlay: (() => void) | undefined = undefined;
  /** Whether the gate paused the element at a seek, holding it until enough is loaded. */
  #isHolding = false;
  /** Whether the next seeking is the player's own step over a gap, never held. */
  #isNextSeekThePlayers = false;
  /** What the gate's last play after a wait waited for, until a seek or a pause. */
  #wait: StartWait | undefined = undefined;
  #checker: ReturnType<typeof setInterval> | undefined = undefined;
  /** While any of these says so, the element follows a group, whose follower moves it. */
  readonly #followings = new Set<() => boolean>();
  /** While any of these says so, the element is asked to play by its group, though it is paused. */
  readonly #askings = new Set<() => boolean>();
  /** Where the element's playback puts it as it starts, in seconds, until a seek (startsAt). */
  #startPositionSeconds: number | undefined = undefined;

  constructor(media: GatedMedia) {
    this.#media = media;
    for (const event of lookAgainOn) {
      media.addEventListener(event, this.#lookAgain);
    }
    media.addEventListener(playerMovedItselfEvent, this.#movedItself);
    media.addEventListener("seeking", this.#seeking);
    media.addEventListener("play", this.#played);
    media.addEventListener("pause", this.#paused);
  }

  /**
   * Plays the element as how does: at once when enough is loaded ahead, else once it is. Only a
   * paused element is played; one that follows a group is played at once, its follower moving it.
   * A play asked while another waits takes its place, made at once too: the one waiting is given up,
   * or a play the browser refused, leaving it paused, was made again by the wait's next look.
   */
  play(how: () => void): void {
    const media = this.#media;
    if (!media.paused) {
      return;
    }
    if (media.ended || this.#isFollowing() || this.#isReady(readyAheadOf(media))) {
      this.#wait = undefined;
      const wasWaiting = this.isWaiting();
      this.#pending = undefined;
      this.#stopChecking();
      this.#playNow(how);
      if (wasWaiting) {
        // Told after the play, as #lookAgain tells it, so its hearers find the element playing.
        media.dispatchEvent(new Event(startGateWaitChangedEvent));
      }
      return;
    }
    this.#waitToPlay(how);
  }

  /** Gives up a play that waits, and a seek's hold: the element stays paused. */
  cancel(): void {
    this.#setPending(undefined);
    this.#isHolding = false;
    this.#stopChecking();
  }

  /** Whether a play waits for enough to be loaded ahead. */
  isWaiting(): boolean {
    return this.#pending !== undefined;
  }

  /** Whether a pause heard now is the gate's own, holding a seek until enough is loaded. */
  isOwnPause(): boolean {
    return this.#isHolding;
  }

  /**
   * What the gate's last play waited for, while the element plays on from it: undefined where it
   * played at once, or has since sought or been paused.
   */
  lastWait(): StartWait | undefined {
    return this.#wait;
  }

  /**
   * Stands aside while isFollowing says the element follows a group, whose follower plays, pauses and
   * seeks it itself; a play waiting then is given up. Returns the end of it.
   */
  standAsideWhile(isFollowing: () => boolean): () => void {
    this.#followings.add(isFollowing);
    return () => {
      this.#followings.delete(isFollowing);
    };
  }

  /**
   * Counts the element asked to play while isAsking says so, as a group that plays or waits for its
   * players asks a follower it holds paused while it loads. Returns the end of it.
   */
  asksToPlayWhile(isAsking: () => boolean): () => void {
    this.#askings.add(isAsking);
    return () => {
      this.#askings.delete(isAsking);
    };
  }

  /**
   * Whether the element is asked to play though it may be paused: a play waits for enough to be
   * loaded ahead, or its group asks it (asksToPlayWhile).
   */
  isAskedToPlay(): boolean {
    return this.isWaiting() || [...this.#askings].some((isAsking) => isAsking());
  }

  /**
   * Holds every play while the element stands before positionSeconds, where its playback puts it by a
   * seek of its own as it starts (hls.js, once its first chunk is in), until the element seeks:
   * what is loaded before that place, the start of the chunk it lies in, is not where the film
   * starts, and a play made on it played the chunk's start until the seek came (a cast taken back
   * 4.4 s in played from 0:00 for a fifth of a second, CI, 2026-12-14). Returns the end of it.
   */
  startsAt(positionSeconds: number): () => void {
    this.#startPositionSeconds = positionSeconds;
    return () => {
      if (this.#startPositionSeconds === positionSeconds) {
        this.#startPositionSeconds = undefined;
      }
    };
  }

  /** Whether the element stands before where its playback is still to put it (startsAt). */
  #isBeforeItsStart(): boolean {
    return (
      this.#startPositionSeconds !== undefined &&
      this.#media.currentTime < this.#startPositionSeconds
    );
  }

  #isFollowing(): boolean {
    return [...this.#followings].some((isFollowing) => isFollowing());
  }

  /**
   * Whether enough is loaded ahead to play by ready (hasRefilled, as a follower after a seek), or
   * the browser loads no more while the element is paused, so waiting gains nothing; never while
   * the element stands before where its playback starts it (startsAt).
   */
  #isReady(ready: ReadyAhead): boolean {
    const media = this.#media;
    if (this.#isBeforeItsStart()) {
      return false;
    }
    return (
      media.networkState === networkIdle || hasRefilled(startingOnFirstLoaded(media), ready.aheadMs)
    );
  }

  #waitToPlay(how: () => void): void {
    this.#setPending(how);
    this.#checker ??= setInterval(this.#lookAgain, startCheckEveryMs);
  }

  /** Keeps how as the play that waits, telling the element as one starts or stops waiting. */
  #setPending(how: (() => void) | undefined): void {
    const wasWaiting = this.#pending !== undefined;
    this.#pending = how;
    if (wasWaiting !== (how !== undefined)) {
      this.#media.dispatchEvent(new Event(startGateWaitChangedEvent));
    }
  }

  #playNow(how: () => void): void {
    this.#lastPlay = how;
    this.#isHolding = false;
    how();
  }

  readonly #lookAgain = (): void => {
    const how = this.#pending;
    if (how === undefined) {
      this.#stopChecking();
      return;
    }
    if (this.#isFollowing() || this.#media.ended) {
      this.cancel(); // an ended element played would start its film over
      return;
    }
    const ready = readyAheadOf(this.#media);
    if (!this.#media.paused || !this.#isReady(ready)) {
      return;
    }
    this.#stopChecking();
    this.#wait = waitOf(ready);
    // Played before the wait is told over, so its hearers find the element playing, not paused.
    this.#pending = undefined;
    this.#playNow(how);
    this.#media.dispatchEvent(new Event(startGateWaitChangedEvent));
  };

  #stopChecking(): void {
    clearInterval(this.#checker);
    this.#checker = undefined;
  }

  readonly #movedItself = (): void => {
    this.#isNextSeekThePlayers = true;
  };

  /**
   * A seek: one the player makes over a gap plays on as it is; one of a playing element to where too
   * little is loaded is paused, before the element can play there, and played on once enough is. One
   * to the film's end (within playedAcrossHoleSeconds of it: a Fire TV stood 1e-11 s short of the duration it said) is
   * not held: the element, playing, ends there as a film played out does; held,
   * it was played at its end, which a browser answers by starting it over (a held seeking key on a
   * Fire TV ran to the end of file 18553 and the film began again, staging, 2026-12-10).
   */
  readonly #seeking = (): void => {
    const isThePlayers = this.#isNextSeekThePlayers;
    this.#isNextSeekThePlayers = false;
    this.#wait = undefined;
    this.#startPositionSeconds = undefined;
    const media = this.#media;
    if (
      isThePlayers ||
      media.paused ||
      media.ended ||
      media.currentTime >= media.duration - playedAcrossHoleSeconds ||
      this.#isFollowing() ||
      loadedAheadMsOf(media) >= readyAheadOf(media).aheadMs
    ) {
      return;
    }
    this.#isHolding = true;
    media.pause();
    this.#waitToPlay(
      this.#lastPlay ??
        ((): void => {
          media.play().catch(() => undefined);
        }),
    );
  };

  /**
   * The element plays: a play that waited is no longer needed. One the gate did not make, as its
   * person's press, plays now, whatever is loaded. A play already paused again as it is heard played
   * nothing, and the wait stays: the Play page's press kept for its start (keepThePressForTheStart in
   * the web app), played and paused at once, gave the gate's wait up, and the owner's next episode
   * opened paused at 0:00, it seems in a full-screen browser (production, 2026-11-11).
   */
  readonly #played = (): void => {
    if (this.#media.paused) {
      return;
    }
    if (this.#pending !== undefined) {
      this.#setPending(undefined);
      this.#wait = undefined;
      this.#stopChecking();
    }
    this.#isHolding = false;
  };

  readonly #paused = (): void => {
    if (!this.#isHolding) {
      this.#wait = undefined;
    }
  };
}

/** Each element's start gate, made as it is first asked for. */
const gates = new WeakMap<object, StartGate>();

/**
 * Whether media, paused, is still asked to play: its start gate's play waits, or its group asks it
 * (StartGate.isAskedToPlay). An element with no start gate is asked by nothing but its own playing:
 * a film page's hidden player, loading its first seconds before Play, is not.
 */
export function isAskedToPlay(media: object): boolean {
  return gates.get(media)?.isAskedToPlay() ?? false;
}

/**
 * Whether media, paused, waits to play once enough is loaded ahead (StartGate.isWaiting), told at
 * each startGateWaitChangedEvent. An element with no start gate waits for nothing.
 */
export function isWaitingToPlay(media: object): boolean {
  return gates.get(media)?.isWaiting() ?? false;
}

/** The element's start gate: one for each element, shared by its page and its session's leader. */
export function startGateOf(media: GatedMedia): StartGate {
  let gate = gates.get(media);
  if (gate === undefined) {
    gate = new StartGate(media);
    gates.set(media, gate);
  }
  return gate;
}
