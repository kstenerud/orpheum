// SPDX-License-Identifier: MPL-2.0

import type { MediaElement } from "./media-element.ts";
import type { Api } from "./client.ts";
import { isWaitingToPlay, startGateOf, startGateWaitChangedEvent } from "./start-gate.ts";
import {
  foreseenStepDownOf,
  playerForesawStepDownEvent,
  type ForeseenStepDown,
} from "./step-down-foresight.ts";

/**
 * A player's interest in its film's chunks, PUT /playback/{token}/wants (D309): the one way the web
 * app's Play page and the player's playback session say it (playback-assembled-once.md phase 3a).
 */

/**
 * Whether video is paused with no play waiting for it (isWaitingToPlay): a pause its
 * person asked for, or a start the browser refused, which a press of play ends. A film its start
 * gate holds until enough is loaded, at its start or after a seek, is meant to play: its controls
 * show Pause, and a press pauses it for good (the owner, 2026-11-15: a film getting ready to play
 * showed ▶, and looked paused). A film whose load failed waits for nothing, whatever its gate
 * still holds: it shows ▶, as before.
 */
export function isPausedAsAsked(video: MediaElement): boolean {
  return video.paused && !isMeantToPlay(video);
}

/**
 * Whether video's start gate holds a play for it (isWaitingToPlay) that can still
 * come: not once its load failed, which leaves the gate's play pending with nothing to fill its wait.
 */
export function isMeantToPlay(video: MediaElement): boolean {
  return video.error === null && isWaitingToPlay(video);
}

/**
 * What a player says it wants of its film's chunks (D309): where it plays from, and whether it is
 * paused. Its quality and its sound the server reads off the chunks it asks for, the first of a new
 * one saying it moved.
 */
export interface SaidInterest {
  readonly positionMs: number;
  readonly isPaused: boolean;
  /**
   * The sound it plays, by the stream its tracks name it: said by a player off the ladder that
   * switched its file's track in place, whose stall's offer then starts that sound.
   */
  readonly soundStream?: string;
  /**
   * The picture it will step down to for its buffer's memory, and where in the film, which the
   * server starts making ahead (D532 §1); absent for none, which ends one said before.
   */
  readonly stepDownPictureStream?: string;
  readonly stepDownFromMs?: number;
}

/**
 * Says what the video's player wants as it pauses, plays again and seeks, so the server finishes
 * only what a paused player keeps ahead, and stops the runs a seek left at once (D309 §2, §7).
 * Paused is said of a film paused as its person asked (isPausedAsAsked), never of one meant to play
 * that waits for enough to be loaded: a seek's, which its start gate pauses until then, was said
 * paused, so the core made it only the half minute ahead, and the run cut there paid FFmpeg's 5 to
 * 8 s open again (file 15497, production, 2026-11-17). Each step-down its player foresees is said
 * as it does, and with every word after while it stands (D532 §1). A pause isNoPersonsPause says
 * is the page's own (the web's press kept for the start) is said of nobody, and a pause made while
 * a seek's seeking is still to come is said by that seeking, the place and the pause in one. Returns
 * the stopping.
 */
export function sayInterestOf<Media extends MediaElement>(
  video: Media,
  say: (said: SaidInterest) => void,
  isNoPersonsPause: (video: Media) => boolean = () => false,
): () => void {
  const at = (): number => Math.round(video.currentTime * 1000);
  // Whether the film is paused, its start gate holding a seek, with the core told it plays.
  let isHeldSaidPlaying = false;
  // Whether the seek under way was said, its seeking heard: until then its seeking is still to come.
  let isSeekSaid = false;
  let foreseen: ForeseenStepDown | undefined;
  const sayWith = (said: SaidInterest): void => {
    say(withForeseen(said, foreseen));
  };
  const listeners: Record<string, (event: Event) => void> = {
    pause: () => {
      // The end pauses the video too: nothing is left ahead to keep. The pause that keeps the
      // press for the start is not the person's, nor the start gate's own, holding a seek. One made
      // with a seek, a follower's hold at its host's seek, is said by the seeking still to come:
      // said here too, the core heard it twice in one instant (the phase 3b walk, 2026-12-08).
      if (isNoPersonsPause(video) || video.ended || (video.seeking && !isSeekSaid)) {
        return;
      }
      if (startGateOf(video).isOwnPause()) {
        isHeldSaidPlaying = true;
        return;
      }
      sayWith({ positionMs: at(), isPaused: true });
    },
    playing: () => {
      isHeldSaidPlaying = false;
      sayWith({ positionMs: at(), isPaused: false });
    },
    seeking: () => {
      isSeekSaid = true;
      const isPaused = isPausedAsAsked(video);
      isHeldSaidPlaying = !isPaused && video.paused;
      sayWith({ positionMs: at(), isPaused });
    },
    seeked: () => {
      isSeekSaid = false;
    },
    // A held seek's wait given up, the film left paused (a press of Pause while it waits), is the
    // person's pause, which no pause event tells: the gate had paused it already.
    [startGateWaitChangedEvent]: () => {
      if (isHeldSaidPlaying && !video.ended && isPausedAsAsked(video)) {
        isHeldSaidPlaying = false;
        sayWith({ positionMs: at(), isPaused: true });
      }
    },
    [playerForesawStepDownEvent]: (event) => {
      foreseen = foreseenStepDownOf(event);
      if (!video.ended) {
        sayWith({ positionMs: at(), isPaused: isPausedAsAsked(video) });
      }
    },
  };
  for (const [event, listener] of Object.entries(listeners)) {
    video.addEventListener(event, listener);
  }
  return () => {
    for (const [event, listener] of Object.entries(listeners)) {
      video.removeEventListener(event, listener);
    }
  };
}

/** said, with the step-down foreseen where there is one (D532 §1). */
function withForeseen(said: SaidInterest, foreseen: ForeseenStepDown | undefined): SaidInterest {
  return foreseen === undefined
    ? said
    : { ...said, stepDownPictureStream: foreseen.pictureStream, stepDownFromMs: foreseen.fromMs };
}

/**
 * Says to the server what the playback to.mediaToken names wants now, by to.headers where they carry a
 * Watch Together guest's membership (D247 §2); one that fails costs nothing.
 */
export function sendInterest(
  api: Api,
  to: {
    readonly mediaToken: string;
    readonly headers?: Readonly<Record<string, string>> | undefined;
  },
  said: SaidInterest,
): void {
  const { mediaToken, headers } = to;
  api
    .PUT("/playback/{token}/wants", {
      params: { path: { token: mediaToken } },
      body: said,
      ...(headers === undefined ? {} : { headers }),
    })
    .catch(() => undefined);
}
