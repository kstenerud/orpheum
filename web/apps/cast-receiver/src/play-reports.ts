// SPDX-License-Identifier: MPL-2.0

import { PlayReporter, ReportRefused, reportEveryMs, type PlayReport } from "@orpheum/player";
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

/**
 * Reports what video does while it plays the playback mediaToken names, started at startPositionMs:
 * its starts, pauses, seeks and end, and where it is every report interval while it plays. Events of
 * a video with no media are ignored, and where it last was while it held some is kept, for the end:
 * the returned stopping lets go of the playback, saying why, as the Play page's does (D258 §2, D309
 * §7), so the core ends its work at once and not at its idle drop, and reports it was left there.
 */
export function reportPlaying(
  api: Api,
  video: HTMLVideoElement,
  playback: { readonly mediaToken: string; readonly startPositionMs: number },
): (leftFor: LeftFor) => void {
  const { mediaToken } = playback;
  let reportSeq = 0;
  const reporter = new PlayReporter(
    (report) => sendReport(api, mediaToken, report),
    () => {
      reportSeq += 1;
      return reportSeq;
    },
  );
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
  const ticker = setInterval(() => {
    if (!video.paused && hasMedia(video)) {
      reporter.flush(positionMs(video));
    }
  }, reportEveryMs);
  return (leftFor) => {
    clearInterval(ticker);
    for (const [event, listener] of Object.entries(listeners)) {
      video.removeEventListener(event, listener);
    }
    leavePlayback(api, mediaToken, leftFor);
    reporter.recordAbandoned(lastHeldPositionMs);
  };
}
