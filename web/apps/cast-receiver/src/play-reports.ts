// SPDX-License-Identifier: MPL-2.0

import {
  PlayReporter,
  ReportRefused,
  framesShownOf,
  reportEveryMs,
  takeLinkNotes,
  watchStalls,
  type PlayReport,
} from "@orpheum/player";
import { leavePlayback, startGateOf, type Api, type components, type LeftFor } from "@orpheum/sdk";

/**
 * The receiver's reports of the playback it plays, to POST /playback/{token}/report, as a Play page
 * playing alone reports its own (cut-a §5): the receiver plays, so it reports (cast-to-device.md §4,
 * its Q2; D555 §1, §3), and the core takes a cast receiver's reports on its cast's film (D465 §2).
 * Without them the core never heard the film play: a Chromecast's film was never "being played", its
 * work never raised to a play's priority (staging, 2026-11-28, file 4445), nor its watching kept.
 */

/** The video's position, in milliseconds. */
function positionMs(video: HTMLVideoElement): number {
  return video.currentTime * 1000;
}

/**
 * Whether the video holds media: one being torn down is emptied first, and then says it is paused at
 * 0:00, which is nothing anyone watched.
 */
function hasMedia(video: HTMLVideoElement): boolean {
  return video.readyState !== HTMLMediaElement.HAVE_NOTHING;
}

/** A status the core answers a report with that sending it again cannot change. */
function isRefusedForGood(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/** Sends one report on the playback mediaToken names; a refusal for good rejects with ReportRefused. */
async function sendReport(api: Api, mediaToken: string, report: PlayReport): Promise<void> {
  const { stalls, standstills, pathMoves, ...rest } = report;
  const body: components["schemas"]["ReportInputBody"] = {
    ...rest,
    events: [...report.events],
    spans: [...report.spans],
    ...(stalls === undefined ? {} : { stalls: [...stalls] }),
    ...(standstills === undefined || standstills === null ? {} : { standstills: [...standstills] }),
    ...(pathMoves === undefined ? {} : { pathMoves: [...pathMoves] }),
  };
  const { response } = await api.POST("/playback/{token}/report", {
    params: { path: { token: mediaToken } },
    body,
  });
  if (response.ok) {
    return;
  }
  const cause = new Error(`the core answered the play report ${String(response.status)}`);
  throw isRefusedForGood(response.status) ? new ReportRefused(cause) : cause;
}

/** The playback reportPlaying reports: its token, where it started, and whether its player failed. */
interface ReportedPlayback {
  readonly mediaToken: string;
  readonly startPositionMs: number;
  readonly hasFailed: () => boolean;
}

/**
 * Has reporter record each stall of video at once, while its player has not failed (hasFailed);
 * returns the stopping.
 */
function reportStalls(
  video: HTMLVideoElement,
  reporter: PlayReporter,
  hasFailed: () => boolean,
): () => void {
  return watchStalls(video, (stall) => {
    if (!hasFailed()) {
      reporter.recordStall(stall.positionMs, video);
    }
  });
}

/**
 * Reports what video does while it plays the playback mediaToken names, started at startPositionMs:
 * its starts, pauses, seeks and end, and where it is every report interval while it plays. Events of
 * a video with no media are ignored, and where it last was while it held some is kept, for the end:
 * the returned stopping lets go of the playback, saying why, as the Play page's does (D258 §2, D309
 * §7), so the core ends its work at once and not at its idle drop, and reports it was left there.
 *
 * Each stall is reported at once, by the Play page's watcher (watchStalls, D247 §2), so the core's
 * lines and diagnosis cover a receiver as a browser (proposals-2026-12-02.md C, step 1); a lower
 * quality the core answers with is not moved to yet (its step 2). A playback whose player failed
 * (hasFailed) records no stall, as the Play page's (D533 §3): its standing still is no stall of the
 * link.
 *
 * Each report says the frames the video showed and dropped since the last, where its browser counts
 * them, and its player's notes on its link, for the core's log.
 */
export function reportPlaying(
  api: Api,
  video: HTMLVideoElement,
  playback: ReportedPlayback,
): (leftFor: LeftFor) => void {
  const { mediaToken, hasFailed } = playback;
  let reportSeq = 0;
  const reporter = new PlayReporter(
    (report) => sendReport(api, mediaToken, report),
    () => {
      reportSeq += 1;
      return reportSeq;
    },
  );
  // The frames its browser counts and its player's notes on its link go with each report, as the
  // Play page's do: a Chromecast that dropped frames here and there showed in no log, which could
  // not say whether it dropped none or counted none (the owner, 2026-12-06).
  reporter.reportFramesWith(() => framesShownOf(video));
  reporter.reportLinkNotesWith(() => takeLinkNotes(video));
  let lastHeldPositionMs = playback.startPositionMs;
  const whileItHoldsMedia = (listener: () => void) => (): void => {
    if (hasMedia(video)) {
      listener();
    }
  };
  const listeners: Record<string, () => void> = {
    playing: whileItHoldsMedia(() => {
      reporter.recordStarted(positionMs(video));
    }),
    pause: whileItHoldsMedia(() => {
      // The start gate's own pause, holding a seek until enough is loaded, is no one's pause.
      if (!video.ended && !startGateOf(video).isOwnPause()) {
        reporter.recordPaused(positionMs(video));
      }
    }),
    seeking: whileItHoldsMedia(() => {
      reporter.recordSeeked(lastHeldPositionMs, positionMs(video));
    }),
    timeupdate: whileItHoldsMedia(() => {
      lastHeldPositionMs = video.seeking ? lastHeldPositionMs : positionMs(video);
    }),
    ended: whileItHoldsMedia(() => {
      reporter.recordCompleted(positionMs(video));
    }),
  };
  for (const [event, listener] of Object.entries(listeners)) {
    video.addEventListener(event, listener);
  }
  const stopWatchingStalls = reportStalls(video, reporter, hasFailed);
  const ticker = setInterval(() => {
    if (!video.paused && hasMedia(video)) {
      reporter.flush(positionMs(video));
    }
  }, reportEveryMs);
  return (leftFor) => {
    clearInterval(ticker);
    stopWatchingStalls();
    for (const [event, listener] of Object.entries(listeners)) {
      video.removeEventListener(event, listener);
    }
    leavePlayback(api, mediaToken, leftFor);
    reporter.recordAbandoned(lastHeldPositionMs);
  };
}
