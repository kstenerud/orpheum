// SPDX-License-Identifier: MPL-2.0

import {
  isStartedByItsPlayback,
  reportVideoEvents as reportPlayerVideoEvents,
  seekTo,
  type PlayReporter,
  type ReportContexts,
  type VideoEventReporting,
  type VideoEventsOf as PlayerVideoEventsOf,
} from "@orpheum/player";

import { decisionTimesOf, forgetDecisionTimes } from "./decision-times.ts";
import { seekAskedEvent, soughtByOf } from "./seek-ahead.ts";
import { startGateFieldsOf, timeSeeks } from "./seek-timing.ts";
import { keepStartNeeded } from "./start-needed.ts";
import { soundOf } from "./startup-sound.ts";
import type { PathMoves } from "./services.tsx";

/**
 * What only the web's pages know of a playing video, handed to the player's one report assembly
 * (startPlayReports, playback-assembled-once.md phase 2): what on the page asked each seek
 * (seek-ahead.ts) and how long each took to be ready (seek-timing.ts), the start's decision times,
 * sound and start gate, where its needs are kept (D631 §1), and the page's path moves.
 */

export { hasMedia, positionMs, startStepFields } from "@orpheum/player";

/** The web's own contexts for a video's reports, with the page's path moves where it has them. */
export function pageReportContexts(pathMoves: PathMoves | undefined): ReportContexts {
  return {
    pathMoves,
    seekAsked: { event: seekAskedEvent, soughtByOf },
    timeSeeks,
    startup: {
      timesOf: decisionTimesOf,
      forget: forgetDecisionTimes,
      keepNeeded: (mediaToken, neededMs) => {
        keepStartNeeded(mediaToken, neededMs);
      },
      fieldsOf: (video) => ({ sound: soundOf(video), ...startGateFieldsOf(video) }),
    },
  };
}

/**
 * Seeks video to where its playback resumes, unless its playback starts it there itself
 * (isStartedByItsPlayback): its seek would only repeat the start.
 */
export function seekWhereItResumes(video: HTMLVideoElement, resumePositionMs: number): void {
  if (!isStartedByItsPlayback(video)) {
    seekTo(video, resumePositionMs);
  }
}

/** The playback whose video's events are told: its token, where it resumes, and its pauses' and seeks' contexts. */
export type VideoEventsOf = Pick<
  PlayerVideoEventsOf,
  "mediaToken" | "resumePositionMs" | "contexts"
>;

/**
 * Tells the reporter what the video does, as the player's reportVideoEvents, with the web's own
 * contexts, and starts it at the playback's resumePositionMs where its playback does not itself.
 */
export function reportVideoEvents(
  video: HTMLVideoElement,
  reporter: PlayReporter,
  playback: VideoEventsOf,
): VideoEventReporting {
  return reportPlayerVideoEvents(video, reporter, {
    ...playback,
    resumeAt: seekWhereItResumes,
    page: pageReportContexts(undefined),
  });
}
