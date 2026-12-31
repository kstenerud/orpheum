// SPDX-License-Identifier: MPL-2.0

import { diagnosisOf, watchStalls, type PlaybackDiagnosis } from "@orpheum/player";
import { firstCharacters, lastCharacters } from "@orpheum/sdk/characters";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import {
  playerBufferedFirstEvent,
  playerMovedItselfEvent,
} from "@orpheum/sdk/together-player-events";
import { useEffect, type RefObject } from "react";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The page's clock, in ms. */
const pageNowMs = (): number => performance.now();

/** What a note says a player holds whose playback keeps no diagnosis: nothing. */
const notDiagnosed: PlaybackDiagnosis = {
  videoBuffered: "",
  audioBuffered: "",
  lastError: "",
  mapping: "",
  mediaSourceState: "",
};

/**
 * The longest a diagnosis note's text may be, in characters, as the server takes it
 * (diagnosisTextMost, internal/core/together/testdata/text-bounds.json): a note longer is refused,
 * and a buffer fragmented by many seeks wrote ranges longer.
 */
export const noteTextMost = 300;

/** A diagnosis cut to what a note carries: each text's last noteTextMost characters, the latest. */
export function noteSized(diagnosis: PlaybackDiagnosis): PlaybackDiagnosis {
  return {
    videoBuffered: lastCharacters(diagnosis.videoBuffered, noteTextMost),
    audioBuffered: lastCharacters(diagnosis.audioBuffered, noteTextMost),
    lastError: firstCharacters(diagnosis.lastError, noteTextMost),
    mapping: firstCharacters(diagnosis.mapping, noteTextMost),
    mediaSourceState: diagnosis.mediaSourceState,
  };
}

/** The fewest ms between two diagnoses of one player: a stall that repeats is said once a while. */
export const diagnoseAtMostEveryMs = 5000;

/**
 * Tells the server's log what a following player's video holds whenever it moved itself over a gap
 * or stalled: an iPhone that jumped 10 s on its own and then sat waiting for a minute said nothing
 * of what it held, and its page reports no stalls of its own (the owner's test, 2026-10-08). As
 * each of its playlists' first chunk is buffered, it tells it too, however soon after another: how
 * hls.js placed that chunk is what says whether the jump was a wrong placing (the sync review).
 */
export function useDiagnosisNotes(
  videoRef: RefObject<VideoElement | null>,
  connection: Pick<TogetherConnection, "note">,
  nowMs: () => number = pageNowMs,
): void {
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    let lastMs = Number.NEGATIVE_INFINITY;
    const diagnose = (why: "movedItself" | "stalled" | "bufferedFirst"): void => {
      const isFirstChunk = why === "bufferedFirst";
      if (!isFirstChunk && nowMs() - lastMs < diagnoseAtMostEveryMs) {
        return;
      }
      // A first chunk's note is outside the limit, and so does not start it: one silenced the
      // stall that came right after it (the M4 closing audit, 2026-10-08).
      if (!isFirstChunk) {
        lastMs = nowMs();
      }
      connection.note({
        kind: "diagnosis",
        why,
        positionMs: Math.round(video.currentTime * 1000),
        readyState: video.readyState,
        ...noteSized(diagnosisOf(video) ?? notDiagnosed),
      });
    };
    const onMoved = (): void => {
      diagnose("movedItself");
    };
    const onBufferedFirst = (): void => {
      diagnose("bufferedFirst");
    };
    video.addEventListener(playerMovedItselfEvent, onMoved);
    video.addEventListener(playerBufferedFirstEvent, onBufferedFirst);
    const stopWatching = watchStalls(video, () => {
      diagnose("stalled");
    });
    return () => {
      video.removeEventListener(playerMovedItselfEvent, onMoved);
      video.removeEventListener(playerBufferedFirstEvent, onBufferedFirst);
      stopWatching();
    };
  }, [videoRef, connection, nowMs]);
}
