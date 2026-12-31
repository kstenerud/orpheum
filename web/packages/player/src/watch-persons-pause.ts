// SPDX-License-Identifier: MPL-2.0

import { startGateOf } from "@orpheum/sdk/start-gate";

import { hasMedia } from "./play-video-events.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * Whether the person paused video, as against its never having played or having failed, emptied or
 * ended, none of which a person asks for: a pause of one holding media, until it plays again (D375
 * §2, a person's pause). A pause of a video in error is the browser's: Chrome on a Mac paused file
 * 59121 as it errored decoding its own picture, and its playback, opened again, would have stood
 * paused (staging, 2026-12-11; recoverFromDecodingErrors). isPausedAtFirst is a pause the person made before this video, carried to it:
 * a film opened paused where its cast's receiver had it paused (D564 §1), or the video before it of
 * the same playback; it holds until the video plays. A cast started from the film keeps this pause,
 * the caster's, and no other (the owner, 2026-11-08; the web's play.tsx useNotesWhereItPlays). A
 * video its start gate holds, paused until enough is loaded where a seek took it, is paused by the
 * gate (isOwnPause) and by no person: its own picture given up while it was held, the film
 * opened again paused and never played (file 18553 on staging, 2026-12-10).
 */
export function watchPersonsPause(
  video: VideoElement,
  isPausedAtFirst = false,
): {
  readonly isPaused: () => boolean;
  readonly stop: () => void;
} {
  let isPaused = isPausedAtFirst;
  const played = (): void => {
    isPaused = false;
  };
  const paused = (): void => {
    isPaused ||=
      hasMedia(video) && !video.ended && video.error === null && !startGateOf(video).isOwnPause();
  };
  video.addEventListener("play", played);
  video.addEventListener("pause", paused);
  return {
    isPaused: () => isPaused,
    stop: () => {
      video.removeEventListener("play", played);
      video.removeEventListener("pause", paused);
    },
  };
}
