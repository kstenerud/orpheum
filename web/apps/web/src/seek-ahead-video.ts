// SPDX-License-Identifier: MPL-2.0

/**
 * The seek being chosen on a video (seek-ahead.ts's SeekAhead), one for each video the player plays.
 * Apart from seek-ahead.ts, which a remote's bar reads too, off the Play page: this file seeks the
 * video through the player's own entry, which reaches hls.js, and the bar of what plays elsewhere
 * must not load it (home-imports.test.ts).
 */

import { seekTo } from "@orpheum/player/without-hls";

import { SeekAhead, seekAimedEvent, seekAskedEvent } from "./seek-ahead.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** A video, the page's element or another engine, which is no page's and has no document. */
type PageVideo = VideoElement & { readonly ownerDocument?: Document | null | undefined };

/** Each video's seek being chosen. */
const videoAheads = new WeakMap<VideoElement, SeekAhead>();

/**
 * The seek being chosen on video, one for every press and bar that seeks it: an arrow's command
 * (player-commands.ts) and its timeline (useVideoTarget), so a press on one ends what the other
 * chose. It tells the video seekAimedEvent as the place shown changes, and takes the video's seeked
 * as its seek landed; the player stops it as it lets the video go (stopSeekAheadOf).
 */
export function seekAheadOf(video: PageVideo): SeekAhead {
  const known = videoAheads.get(video);
  if (known !== undefined) {
    return known;
  }
  const ahead = new SeekAhead({
    seek: (positionMs, askedBy) => {
      if (askedBy !== undefined) {
        video.dispatchEvent(new CustomEvent(seekAskedEvent, { detail: askedBy }));
      }
      seekTo(video, positionMs);
    },
    changed: () => {
      video.dispatchEvent(new Event(seekAimedEvent));
    },
    releases: releasesOf(video),
  });
  // Any seek landing ends the wait, a Watch Together follower's own undoing a seek too.
  video.addEventListener("seeked", () => {
    if (!video.seeking) {
      ahead.landed();
    }
  });
  videoAheads.set(video, ahead);
  return ahead;
}

/**
 * Stops the seek being chosen on video, if any, making no seek: its player lets the video go
 * (Stage, film-player.tsx). A seek a press aimed waits for the presses to rest, and with nothing to
 * stop it, it outlived the player and seeked a video no page showed (check-pr, 2026-11-18).
 */
export function stopSeekAheadOf(video: VideoElement): void {
  videoAheads.get(video)?.stop();
}

/**
 * Where a press's release ends the seek it aimed (SeekAhead's releases): the window of the page the
 * video is an element of; an engine that is no page's element has none, and its seeks wait for no
 * release.
 */
function releasesOf(video: PageVideo): EventTarget | undefined {
  return video.ownerDocument?.defaultView ?? undefined;
}
