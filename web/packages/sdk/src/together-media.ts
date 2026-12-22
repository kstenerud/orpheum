// SPDX-License-Identifier: MPL-2.0

/**
 * What a following player's media holds, as together-follow.ts reads it: where it is, what it
 * loaded, and whether that is enough to play on.
 */

import type { MediaElement } from "./media-element.ts";
import type { SyncTuning } from "./together.ts";

/**
 * After a stall, a player is ready again only with this much of the film loaded ahead of it, and
 * after a seek or at its start where its player cannot say how long its next chunk takes to load
 * (ready-ahead.ts). Ready at its first frame, a player whose link is slower than the film plays that
 * frame and stalls again, and a group that waits for it plays and freezes in turn without end (the
 * owner's first test, 2026-10-05). The browser does not wait for more itself: it plays at canplay
 * (idiosyncrasies.md).
 */
export const refillAheadMs = 10_000;

/** The part of a video or audio element that following a group uses. */
export type FollowedMedia = Pick<
  MediaElement,
  | "currentTime"
  | "muted"
  | "autoplay"
  | "playbackRate"
  | "preservesPitch"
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
 * HTMLMediaElement.HAVE_METADATA, HAVE_FUTURE_DATA and NETWORK_IDLE, which a plain page may not
 * define.
 */
export const haveMetadata = 1;
export const haveFutureData = 3;
export const networkIdle = 1;

/** The player's position, in ms. */
export function positionMsOf(media: FollowedMedia): number {
  return media.currentTime * 1000;
}

/** Whether the player is where the group is, near enough to play along without a seek. */
export function isInStep(media: FollowedMedia, expectedMs: number, tuning: SyncTuning): boolean {
  return (
    media.readyState >= haveFutureData &&
    !media.seeking &&
    Math.abs(positionMsOf(media) - expectedMs) <= tuning.seekDriftBeyondMs
  );
}

/**
 * Whether the player has loaded enough ahead to play on after a stall or a seek: aheadMs, or
 * up to the film's end, or all the browser will load while it is paused, since the browser has
 * stopped loading and waiting longer gains nothing. What is loaded reaches the end within a hole it
 * plays across: a film's last sample ends a hair before the duration its element says (10.083333 s
 * of 10.083334, a 10 s film in the browser tier, whose start therefore never came, 2026-10-28).
 */
export function hasRefilled(
  media: Pick<
    FollowedMedia,
    "readyState" | "networkState" | "buffered" | "currentTime" | "duration"
  >,
  aheadMs: number = refillAheadMs,
): boolean {
  if (media.readyState < haveFutureData) {
    return false;
  }
  if (media.networkState === networkIdle) {
    return true;
  }
  const endSeconds = loadedEndSeconds(media);
  return (
    endSeconds !== undefined &&
    ((endSeconds - media.currentTime) * 1000 >= aheadMs ||
      endSeconds >= media.duration - playedAcrossHoleSeconds)
  );
}

/**
 * How far before what it loaded a player's position may be and still be on it, in seconds: a
 * player held at its start through playableAt can read a hair before it. One scan, hasRefilled's,
 * once lacked it, and a player so held kept saying it buffered (the M4 closing audit, 2026-10-08).
 */
const onLoadedToleranceSeconds = 0.001;

/**
 * The widest hole in what a player loaded that it plays across as if there were none, in seconds:
 * hls.js's own `maxBufferHole` (0.1 s by default, which the player keeps), the hole its gap
 * controller steps over as the video plays. A paused video steps over nothing (idiosyncrasies.md, "A
 * paused player is never stepped over a gap"), so a hole of 60 ms between two sound renditions'
 * chunks, 1.5 s past where a cast's receiver was held for its group's wait, ended what it had
 * loaded there: it never had enough ahead to be ready, and its group waited on it for good (the
 * owner's cast to Firefox on a Mac, staging, 2026-10-28).
 */
export const playedAcrossHoleSeconds = 0.1;

/**
 * The end, in seconds, of what the player loaded where it is, read on across holes no wider than
 * playedAcrossHoleSeconds; undefined where it loaded nothing.
 */
function loadedEndSeconds(
  media: Pick<FollowedMedia, "buffered" | "currentTime">,
): number | undefined {
  const { buffered, currentTime } = media;
  let endSeconds: number | undefined = undefined;
  for (let index = 0; index < buffered.length; index++) {
    const startSeconds = buffered.start(index);
    const isOn =
      endSeconds === undefined
        ? startSeconds - onLoadedToleranceSeconds <= currentTime &&
          currentTime <= buffered.end(index)
        : startSeconds - endSeconds <= playedAcrossHoleSeconds;
    if (isOn) {
      endSeconds = buffered.end(index);
    } else if (endSeconds !== undefined) {
      break;
    }
  }
  return endSeconds;
}

/** Whether the player has loaded the film from fromMs through throughMs, in one stretch. */
export function isLoadedThrough(media: FollowedMedia, fromMs: number, throughMs: number): boolean {
  const { buffered } = media;
  for (let index = 0; index < buffered.length; index++) {
    if (buffered.start(index) * 1000 <= fromMs && throughMs <= buffered.end(index) * 1000) {
      return true;
    }
  }
  return false;
}

/** The end, in ms, of what the player loaded where it is, or undefined where it loaded nothing. */
export function loadedEndMs(
  media: Pick<FollowedMedia, "buffered" | "currentTime">,
): number | undefined {
  const endSeconds = loadedEndSeconds(media);
  return endSeconds === undefined ? undefined : endSeconds * 1000;
}

/** Whether the player's position is on something it loaded, to within a millisecond. */
function isOnLoaded(media: FollowedMedia): boolean {
  return loadedEndSeconds(media) !== undefined;
}

/**
 * Where a paused player can be held at expectedMs: there, or, when that falls in a gap just
 * before what it loaded, within the seek threshold, the start of what it loaded. A copied picture
 * is cut at its source's keyframes, so its first loaded frame can come a moment after the group's
 * position; a paused player never steps over that gap as a playing one does, is never ready, and
 * held the group up for good (the owner's test, 2026-10-06, a copied HEVC picture on a Mac). Past
 * the film's end, as a group's clock runs on a moment after it, its end: the browser keeps a seek
 * past it there, and each was followed by another (the browser tier, 2026-10-18).
 */
function playableAt(media: FollowedMedia, expectedMs: number, tuning: SyncTuning): number {
  if (Number.isFinite(media.duration) && expectedMs > media.duration * 1000) {
    return media.duration * 1000;
  }
  const { buffered } = media;
  const expectedSeconds = expectedMs / 1000;
  for (let index = 0; index < buffered.length; index++) {
    const startSeconds = buffered.start(index);
    if (startSeconds <= expectedSeconds && expectedSeconds <= buffered.end(index)) {
      return expectedMs;
    }
    if (
      startSeconds > expectedSeconds &&
      (startSeconds - expectedSeconds) * 1000 <= tuning.seekDriftBeyondMs
    ) {
      return startSeconds * 1000;
    }
  }
  return expectedMs;
}

/**
 * Where a player held paused for its group at expectedMs seeks to, or undefined where it stays: where
 * it can be held (playableAt), when it is away from there by more than the drift left alone, or, while
 * its own seek ownSeek still loads, by more than the seek threshold, since the browser's player moves
 * it a little as it loads (hls.js steps over a gap at the start of what it loaded), and a seek for that
 * would start the load again, and again, and the player never loads at all (the owner's test,
 * 2026-10-05, on a slow link). A player held just before the first frame it loaded, by however
 * little, is moved onto it: a paused player never steps over the gap, and one not on what it loaded
 * is never ready. Both players held at 0 with 0.04 s to 60 s loaded, a gap under the drift left
 * alone, and held the group up for good (staging, 2026-10-06).
 */
export function holdSeekMs(
  media: FollowedMedia,
  held: { readonly expectedMs: number; readonly tuning: SyncTuning },
  ownSeek: { readonly isLoading: boolean; readonly toMs: number | undefined },
): number | undefined {
  const { expectedMs, tuning } = held;
  const holdPositionMs = playableAt(media, expectedMs, tuning);
  const awayMs = Math.abs(positionMsOf(media) - holdPositionMs);
  const isBeforeWhatItLoaded =
    !ownSeek.isLoading && holdPositionMs > expectedMs && !isOnLoaded(media);
  const { leaveDriftUpToMs, seekDriftBeyondMs } = tuning;
  const isAway = awayMs > (ownSeek.isLoading ? seekDriftBeyondMs : leaveDriftUpToMs);
  return (isAway || isBeforeWhatItLoaded) &&
    maySeekTo(media, holdPositionMs, { soughtToMs: ownSeek.toMs, farMs: seekDriftBeyondMs })
    ? holdPositionMs
    : undefined;
}

/**
 * Whether a player may seek to toMs now: not while it still loads a seek, unless that seek, to
 * soughtToMs, went more than farMs from toMs. A group sought again while this player still loads
 * where it went before is followed at once: an iPhone loading a chunk not yet made went on waiting
 * for it, 3.5 to 9 s, before it asked for the new place (the owner's jumps, 2026-10-12).
 */
function maySeekTo(
  media: FollowedMedia,
  toMs: number,
  ownSeek: { readonly soughtToMs: number | undefined; readonly farMs: number },
): boolean {
  const { soughtToMs, farMs } = ownSeek;
  return !media.seeking || (soughtToMs !== undefined && Math.abs(toMs - soughtToMs) > farMs);
}
