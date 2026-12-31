// SPDX-License-Identifier: MPL-2.0

/**
 * How long the person's seeks take to play again, and what the start gate waited for before a start
 * or a seek played, for the play report (play-state-video-events.ts).
 */

import type { PlayReporter } from "@orpheum/player";
import type { components } from "@orpheum/sdk/gen/api";
import { loadedAheadMsOf, startGateOf } from "@orpheum/sdk/start-gate";
import { chunkLoadedOf, playerLoadedChunkEvent } from "@orpheum/sdk/together-player-events";

import { seekNeededMemory, type StartNeededMemory } from "./start-needed.ts";
import { stepsOf } from "./steps-of.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The video's position, in milliseconds. */
function positionMs(video: VideoElement): number {
  return video.currentTime * 1000;
}

/**
 * How much film the video had loaded ahead as it played, and, where its start gate waited before it
 * played, what it waited for and the next chunk's expected load set against it (start-gate.ts in the
 * SDK): what the start's and a seek's log lines say, so a reader sees the gate work.
 */
export function startGateFieldsOf(
  video: VideoElement,
): Pick<
  components["schemas"]["SeekBody"],
  "loadedAheadMs" | "waitedForAheadMs" | "nextChunkLoadMs" | "nextChunkLoadFrom"
> {
  const wait = startGateOf(video).lastWait();
  return {
    loadedAheadMs: loadedAheadMsOf(video),
    ...(wait === undefined ? {} : { waitedForAheadMs: wait.waitedForAheadMs }),
    ...(wait?.nextChunkLoadMs === undefined ? {} : { nextChunkLoadMs: wait.nextChunkLoadMs }),
    ...(wait === undefined ? {} : { nextChunkLoadFrom: wait.nextChunkLoadFrom }),
  };
}

/** A seek on its way: from where, when it began on the page's clock, and when each track loaded. */
interface PendingSeek {
  readonly fromMs: number;
  seekedMonoMs: number;
  pictureAfterMs?: number;
  soundAfterMs?: number;
}

/**
 * Times each of the person's seeks, from its last seeking (a drag seeks again and again) to playing,
 * or, for a paused video, to being able to play, and tells the reporter (the owner, 2026-10-12: a
 * jump that felt slow could not be measured): with the report the started event sends, or at once
 * when paused, with when its first chunks of picture and sound arrived, to say which it waited on;
 * a seek its start gate holds paused until enough is loaded is timed to its playing. Each time is
 * kept as the device's, in memory (seekNeededMemory, D802). Its listeners go on the video before the
 * started event's.
 */
export function timeSeeks(
  video: VideoElement,
  reporter: Pick<PlayReporter, "recordSeekReady" | "flush">,
  memory: StartNeededMemory = seekNeededMemory(),
): {
  readonly seeking: (fromMs: number) => void;
  readonly listeners: Record<string, (event: Event) => void>;
} {
  let pending: PendingSeek | undefined;
  const ready = (): boolean => {
    if (pending === undefined || video.seeking) {
      return false;
    }
    const readyAfterMs = Math.max(0, Math.round(performance.now() - pending.seekedMonoMs));
    memory.keep(readyAfterMs);
    reporter.recordSeekReady({
      fromPositionMs: Math.max(0, Math.round(pending.fromMs)),
      toPositionMs: Math.max(0, Math.round(positionMs(video))),
      readyAfterMs,
      ...(video.paused ? { isPaused: true } : {}),
      ...(pending.pictureAfterMs === undefined ? {} : { pictureAfterMs: pending.pictureAfterMs }),
      ...(pending.soundAfterMs === undefined ? {} : { soundAfterMs: pending.soundAfterMs }),
      ...stepsOf(video),
      ...startGateFieldsOf(video),
    });
    pending = undefined;
    return true;
  };
  return {
    listeners: {
      playing: () => {
        ready();
      },
      canplay: () => {
        if (video.paused && !startGateOf(video).isOwnPause() && ready()) {
          reporter.flush(positionMs(video));
        }
      },
      [playerLoadedChunkEvent]: (event: Event) => {
        const loaded = chunkLoadedOf(event);
        if (pending === undefined || loaded === undefined) {
          return;
        }
        const afterMs = Math.max(0, Math.round(performance.now() - pending.seekedMonoMs));
        if (loaded.track === "video") {
          pending.pictureAfterMs ??= afterMs;
        } else {
          pending.soundAfterMs ??= afterMs;
        }
      },
    },
    seeking: (fromMs) => {
      // A seek again before the last was ready keeps where it came from and what it loaded.
      pending = { fromMs, ...pending, seekedMonoMs: performance.now() };
    },
  };
}
