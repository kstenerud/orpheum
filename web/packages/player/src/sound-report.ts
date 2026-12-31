// SPDX-License-Identifier: MPL-2.0

import { soundChangeCauseOf } from "@orpheum/sdk/sound-change-cause";

import { diagnosisOf } from "./diagnosis.ts";
import { lastMinuteOf, rememberPlayerEvent } from "./recent-events.ts";
import { bufferedTextMost, type PlayReporter } from "./report.ts";
import { playerFoundSoundHoleEvent, soundHoleFoundOf } from "./sound-hole.ts";
import { watchSoundGoneQuiet } from "./sound-quiet.ts";
import { problemReportOpenedEvent } from "./problem-report-mark.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";
import { lastCharacters } from "@orpheum/sdk/characters";

/**
 * What a playing film's report says of its sound and of its viewer's problem reports (D898): its
 * sound gone quiet and come back (sound-quiet.ts), each hole in its sound alone (sound-hole.ts), each
 * change of its volume or muting with what made it (sound-change-cause.ts), and each moment the
 * viewer opens Report a problem, with the player's minute before it (recent-events.ts). A
 * guest's sound went quiet for about 11 minutes on production and nothing in the log said so.
 */

/** A position in seconds as a report's ms. */
function ms(positionS: number): number {
  return Math.max(0, Math.round(positionS * 1000));
}

/** The video's buffers as a report carries them, where its player keeps a diagnosis. */
function buffersOf(video: VideoElement): { videoBuffered?: string; audioBuffered?: string } {
  const diagnosis = diagnosisOf(video);
  return diagnosis === undefined
    ? {}
    : {
        videoBuffered: lastCharacters(diagnosis.videoBuffered, bufferedTextMost),
        audioBuffered: lastCharacters(diagnosis.audioBuffered, bufferedTextMost),
      };
}

/** What reportSound tells of what it hears. */
type SoundReporter = Pick<
  PlayReporter,
  "recordSoundQuiet" | "recordSoundHole" | "recordVolumeChange" | "recordProblemReportOpened"
>;

/** What each of reportSound's listeners is given: the video, its reporter and its recent events. */
interface SoundHeard {
  readonly video: VideoElement;
  readonly reporter: SoundReporter;
  readonly nowMs: () => number;
  readonly remember: (text: string) => void;
}

/** Reports the video's sound gone quiet or come back (sound-quiet.ts). Returns the stopping. */
function reportQuiet({ video, reporter, nowMs, remember }: SoundHeard): () => void {
  return watchSoundGoneQuiet(
    video,
    (change) => {
      remember(
        `sound ${change.kind === "quiet" ? "quiet" : "back"} at ${change.positionS.toFixed(1)} s`,
      );
      reporter.recordSoundQuiet({
        kind: change.kind,
        positionMs: ms(change.positionS),
        quietForMs: Math.round(change.quietForMs),
        decodedBytes: change.decodedBytes,
        volume: video.volume,
        ...buffersOf(video),
      });
    },
    nowMs,
  );
}

/** The listener reporting each hole in the video's sound alone its player finds (sound-hole.ts). */
function holeListener({ reporter, remember }: SoundHeard): (event: Event) => void {
  return (event) => {
    const hole = soundHoleFoundOf(event);
    if (hole === undefined) {
      return;
    }
    remember(`sound hole ${hole.startS.toFixed(2)}-${hole.endS.toFixed(2)} s after ${hole.after}`);
    reporter.recordSoundHole({
      positionMs: ms(hole.positionS),
      holeStartMs: ms(hole.startS),
      holeEndMs: ms(hole.endS),
      after: hole.after,
      videoBuffered: lastCharacters(hole.videoBuffered, bufferedTextMost),
      audioBuffered: lastCharacters(hole.audioBuffered, bufferedTextMost),
    });
  };
}

/** The listener reporting each change of the video's volume or muting, with its cause. */
function volumeListener({ video, reporter, nowMs, remember }: SoundHeard): () => void {
  return () => {
    const cause = soundChangeCauseOf(video, nowMs) ?? "browser";
    remember(`volume ${video.volume.toFixed(2)}${video.muted ? " muted" : ""} by ${cause}`);
    reporter.recordVolumeChange({
      positionMs: ms(video.currentTime),
      volume: Math.min(1, Math.max(0, video.volume)),
      isMuted: video.muted,
      cause,
    });
  };
}

/** The listener reporting the viewer's opening of Report a problem, with the last minute's events. */
function problemReportListener({ video, reporter, nowMs, remember }: SoundHeard): () => void {
  return () => {
    reporter.recordProblemReportOpened({
      positionMs: ms(video.currentTime),
      recentEvents: lastMinuteOf(video, nowMs()),
    });
    remember("problem report opened");
  };
}

/** The listener keeping a play, a pause or a wait of the video, as what among its recent events. */
function stepListener({ video, remember }: SoundHeard, what: string): () => void {
  return () => {
    remember(`${what} at ${video.currentTime.toFixed(1)} s`);
  };
}

/**
 * Reports video's sound and its viewer's opening of Report a problem (D898), and keeps its plays,
 * pauses and waits with its recent events, which a problem report carries. nowMs is the page's
 * monotonic clock. Returns the stopping.
 */
export function reportSound(
  video: VideoElement,
  reporter: SoundReporter,
  nowMs: () => number = () => performance.now(),
): () => void {
  const heard: SoundHeard = {
    video,
    reporter,
    nowMs,
    remember: (text) => {
      rememberPlayerEvent(video, text, nowMs());
    },
  };
  const stopWatchingQuiet = reportQuiet(heard);
  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    [playerFoundSoundHoleEvent, holeListener(heard)],
    ["volumechange", volumeListener(heard)],
    [problemReportOpenedEvent, problemReportListener(heard)],
    ["playing", stepListener(heard, "playing")],
    ["pause", stepListener(heard, "pause")],
    ["waiting", stepListener(heard, "waiting")],
  ];
  for (const [type, listener] of listeners) {
    video.addEventListener(type, listener);
  }
  return () => {
    stopWatchingQuiet();
    for (const [type, listener] of listeners) {
      video.removeEventListener(type, listener);
    }
  };
}
