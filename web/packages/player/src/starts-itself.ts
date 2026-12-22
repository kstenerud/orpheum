// SPDX-License-Identifier: MPL-2.0

/**
 * The videos whose chunked playback hls.js starts where it was asked to (startPositionSeconds): hls.js
 * seeks there itself once its first chunk is in, to the chunk's first frame where that comes just
 * after the position. A page that seeks such a video itself as its metadata loads gets there first,
 * hls.js then leaves the seek be, and the video waits before the first frame until hls.js skips the
 * hole: 1.2 s of a start at a chunk's start, whose picture's first frame is one frame after it (the
 * lead's Fire TV Stick, 2026-12-06, D626).
 */
import { startGateOf, type GatedMedia } from "@orpheum/sdk/start-gate";

const startedByHls = new WeakSet<object>();

/** What attaching reads of hls.js: its attaching to a video, and its end. */
interface Attaching<Video extends object> {
  readonly attachMedia: (video: Video) => void;
  readonly destroy: () => void;
}

/**
 * Attaches hls to video, marked as started where asked by it, at startPositionSeconds, until the playback
 * is over, and no play made on it before it stands there (StartGate.startsAt); returns how to end
 * the playback: the mark dropped and hls destroyed.
 */
export function attachedStartingItself<Video extends GatedMedia>(
  hls: Attaching<Video>,
  video: Video,
  startPositionSeconds: number,
): () => void {
  startedByHls.add(video);
  const stopHolding = startGateOf(video).startsAt(startPositionSeconds);
  hls.attachMedia(video);
  return () => {
    stopHolding();
    startedByHls.delete(video);
    hls.destroy();
  };
}

/** Whether video's playback puts it where it starts by itself, so that its page does not seek it there. */
export function isStartedByItsPlayback(video: object): boolean {
  return startedByHls.has(video);
}

/**
 * How far past the place a playback starts hls.js is told to start, in seconds: under half a frame of
 * any film, and far over what adding a playlist's lengths up as floats is ever out by.
 */
const startsInsideChunkBySeconds = 0.02;

/**
 * Where hls.js is told to start a playback from positionSeconds: a moment past it, as a resume starts on its
 * chunk's very start (D626) and hls.js, adding the playlist's lengths up as floats and allowing a start
 * no tolerance, finds a start a hair above the place in the chunk before it; the device then decodes
 * that whole chunk before showing a frame (idiosyncrasies.md, "hls.js starts in the chunk before a
 * start on a chunk's very start"). A start at 0 is the first chunk's whatever is added, and stays 0.
 */
export function insideItsChunkSeconds(positionSeconds: number): number {
  return positionSeconds > 0 ? positionSeconds + startsInsideChunkBySeconds : positionSeconds;
}
