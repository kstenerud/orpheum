// SPDX-License-Identifier: MPL-2.0

import type { ReopenAt } from "@orpheum/sdk/playback-reopen";
import type { OwnAskCause } from "@orpheum/sdk/playback-request";

import { playerFoundUnplayableEvent, unplayableOf } from "./unplayable.ts";
import { ownSoundGivenUpOf, playerOwnSoundGivenUpEvent } from "./skip-unmade.ts";
import { watchPersonsPause } from "./watch-persons-pause.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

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
  video: VideoElement,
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
