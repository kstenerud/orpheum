// SPDX-License-Identifier: MPL-2.0

import Hls from "hls.js";

import { startGateOf } from "@orpheum/sdk/start-gate";

import { watchPersonsPause } from "./watch-persons-pause.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** What playing on after a rebuild needs of hls.js: the rebuild, and the attach it waits for. */
export type RebuildingHls = Pick<Hls, "recoverMediaError" | "once" | "off">;

/**
 * Plays video on, through its start gate, once each rebuild of its media in place is attached, where
 * the person had it playing: a rebuild's new media source leaves the video paused (the load
 * algorithm, in Chrome and Firefox alike, with no pause event), and the browser may have paused it
 * at its own error besides, which is no person's (watchPersonsPause). A pause the person made stays a
 * pause, and a video that never played is not played (paused at first). Every rebuild in place passes
 * hls.recoverMediaError, so the play on is made there, once for all of them: ours (loadAgainFrom), at
 * a decoding error recovered or given up (recoverFromDecodingErrors), a quality given up at a
 * standstill, a hole or a chunk judged unplayable (giveUpLoading, lookAtPlaying), a chunk the core
 * cannot make stepped over (skipChunksNotMade); and hls.js's own, at a chunk the browser refused to
 * append (error-controller.ts, ResetMediaSource, which calls the instance's recoverMediaError). A
 * film's own picture given up opens a new playback besides (whenCopyGivenUp), which carries the
 * person's pause itself. Returns the stopping.
 */
export function playOnAfterEachRebuild(hls: RebuildingHls, video: VideoElement): () => void {
  const pause = watchPersonsPause(video, true);
  const rebuild = hls.recoverMediaError.bind(hls);
  let isStopped = false;
  let isWaiting = false;
  const playOn = (): void => {
    isWaiting = false;
    if (isStopped || pause.isPaused() || video.ended) {
      return;
    }
    startGateOf(video).play(() => {
      video.play().catch(() => undefined);
    });
  };
  // On the instance, where hls.js's own error controller calls it (this.hls.recoverMediaError).
  Reflect.set(hls, "recoverMediaError", (): void => {
    if (!isStopped && !isWaiting) {
      isWaiting = true;
      hls.once(Hls.Events.MEDIA_ATTACHED, playOn);
    }
    rebuild();
  });
  return () => {
    isStopped = true;
    hls.off(Hls.Events.MEDIA_ATTACHED, playOn);
    pause.stop();
  };
}
