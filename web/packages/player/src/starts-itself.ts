// SPDX-License-Identifier: MPL-2.0

/**
 * The videos whose chunked playback hls.js starts where it was asked to (startPositionS): hls.js
 * seeks there itself once its first chunk is in, to the chunk's first frame where that comes just
 * after the position. A page that seeks such a video itself as its metadata loads gets there first,
 * hls.js then leaves the seek be, and the video waits before the first frame until hls.js skips the
 * hole: 1.2 s of a start at a chunk's start, whose picture's first frame is one frame after it (the
 * lead's Fire TV Stick, 2026-12-06, D626).
 */
const startedByHls = new WeakSet<object>();

/** What attaching reads of hls.js: its attaching to a video, and its end. */
interface Attaching<Video extends object> {
  readonly attachMedia: (video: Video) => void;
  readonly destroy: () => void;
}

/**
 * Attaches hls to video, marked as started where asked by it until the playback is over; returns how
 * to end the playback: the mark dropped and hls destroyed.
 */
export function attachedStartingItself<Video extends object>(
  hls: Attaching<Video>,
  video: Video,
): () => void {
  startedByHls.add(video);
  hls.attachMedia(video);
  return () => {
    startedByHls.delete(video);
    hls.destroy();
  };
}

/** Whether video's playback puts it where it starts by itself, so that its page does not seek it there. */
export function isStartedByItsPlayback(video: object): boolean {
  return startedByHls.has(video);
}
