// SPDX-License-Identifier: MPL-2.0

import { type OwnAskCause, type ReopenAt, startGateOf } from "@orpheum/sdk";

import { playerFoundUnplayableEvent, unplayableOf } from "./chunked.ts";
import { hasMedia } from "./play-video-events.ts";
import { ownSoundGivenUpOf, playerOwnSoundGivenUpEvent } from "./skip-unmade.ts";

/**
 * Whether the person paused video, as against its never having played or having failed, emptied or
 * ended, none of which a person asks for: a pause of one holding media, until it plays again (D375
 * §2, a person's pause). A pause of a video in error is the browser's: Chrome on a Mac paused file
 * 59121 as it errored decoding its own picture, and its playback, opened again, would have stood
 * paused (staging, 2026-12-11; giveUpWhatCannotBeDecoded). isPausedAtFirst is a pause the person made before this video, carried to it:
 * a film opened paused where its cast's receiver had it paused (D564 §1), or the video before it of
 * the same playback; it holds until the video plays. A cast started from the film keeps this pause,
 * the caster's, and no other (the owner, 2026-11-08; the web's play.tsx useNotesWhereItPlays). A
 * video its start gate holds, paused until enough is loaded where a seek took it, is paused by the
 * gate (isOwnPause) and by no person: its own picture given up while it was held, the film
 * opened again paused and never played (file 18553 on staging, 2026-12-10).
 */
export function watchPersonsPause(
  video: HTMLVideoElement,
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

/**
 * Why a playback is asked for again in place of the film's own picture or sound, copied, given up:
 * the twin is offered in place of the picture (D323 §2), the sound the server makes in place of the
 * sound (D533 §2).
 */
export type CopyGivenUpCause = Extract<OwnAskCause, "ownPictureGivenUp" | "ownSoundGivenUp">;

/**
 * Tells onGivenUp where the video stood when its player gave the film's own picture up as one its
 * device cannot play (D266), for the playback to be asked for again from there, at the twin (D323
 * §2), or its own sound, copied, as one the core cannot make, at the sound the server makes (D533
 * §2); and which, as the cause it is asked with. It is paused only where the person paused it: a
 * video yet to show its first frame reads as paused, and opened again paused it never started (the
 * owner's test, 2026-11-03: Play on a film's page opened the player and did not play). Returns the
 * stopping.
 */
export function whenCopyGivenUp(
  video: HTMLVideoElement,
  onGivenUp: (at: ReopenAt, cause: CopyGivenUpCause) => void,
): () => void {
  const pause = watchPersonsPause(video);
  const onPicture = (event: Event): void => {
    const unplayable = unplayableOf(event);
    if (unplayable?.isFilmsOwnPicture === true) {
      onGivenUp(
        { positionMs: unplayable.positionMs, isPaused: pause.isPaused() },
        "ownPictureGivenUp",
      );
    }
  };
  const onSound = (event: Event): void => {
    const givenUp = ownSoundGivenUpOf(event);
    if (givenUp !== undefined) {
      onGivenUp({ positionMs: givenUp.positionMs, isPaused: pause.isPaused() }, "ownSoundGivenUp");
    }
  };
  video.addEventListener(playerFoundUnplayableEvent, onPicture);
  video.addEventListener(playerOwnSoundGivenUpEvent, onSound);
  return () => {
    pause.stop();
    video.removeEventListener(playerFoundUnplayableEvent, onPicture);
    video.removeEventListener(playerOwnSoundGivenUpEvent, onSound);
  };
}
