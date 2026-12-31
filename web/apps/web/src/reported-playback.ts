// SPDX-License-Identifier: MPL-2.0

import { markProblemReportOpened, playerHistoryOf } from "@orpheum/player";
import type { components } from "@orpheum/sdk/gen/api";
import type { PlaybackReport } from "@orpheum/sdk/together";
import { HAVE_FUTURE_DATA, type VideoElement } from "@orpheum/sdk/media-element";

// The player's state as a problem report carries it (D524 §2), read from the video as ⚙'s Report a
// problem opens (problem-report.tsx draws the report).

/** The player's state as a report from ⚙ carries it (D524 §2). */
export type ReportedPlayback = components["schemas"]["ProblemReportPlaybackBody"];

/**
 * The player's state for a report from ⚙ (D524 §2): its file and its playback (by the number the
 * core's log lines name it by, when the page holds it), where the film stands, how it plays (its own
 * file as it is, or converted, at what rate over what link), whether it plays, is paused or waits
 * for data, and the player's last ten minutes, where it played in chunks (D761 §2).
 */
export function playbackNow(
  of: { readonly fileId: number; readonly playbackId?: number | undefined },
  video: VideoElement | null,
  playing: PlaybackReport | undefined,
): ReportedPlayback {
  return {
    fileId: of.fileId,
    ...(of.playbackId === undefined ? {} : { playbackId: of.playbackId }),
    positionMs: video === null ? 0 : Math.max(0, Math.round(video.currentTime * 1000)),
    quality: qualityOf(playing),
    state: stateOf(video),
    ...historyOf(video),
  };
}

/**
 * The player's state as Report a problem opens from the player (playbackNow), the moment marked in
 * its play report with the player's last minute of events, so the server's log has its time whether
 * or not the report is then sent (D898 §4): ⚙'s and the too-slow notice's alike.
 */
export function playbackAsReportOpens(
  of: { readonly fileId: number; readonly playbackId?: number | undefined },
  video: VideoElement | null,
  playing: PlaybackReport | undefined,
): ReportedPlayback {
  if (video !== null) {
    markProblemReportOpened(video);
  }
  return playbackNow(of, video, playing);
}

/** The player's recent history in video, for a report; nothing where it has none (D761 §2). */
function historyOf(video: VideoElement | null): Pick<ReportedPlayback, "history"> {
  const history = video === null ? [] : playerHistoryOf(video);
  return history.length === 0 ? {} : { history: [...history] };
}

/** How the film plays, in the report's words: "converted, 4000 kb/s over 12000 kb/s". */
export function qualityOf(playing: PlaybackReport | undefined): string {
  if (playing === undefined) {
    return "";
  }
  const rate = playing.qualityKbps === undefined ? "" : `, ${String(playing.qualityKbps)} kb/s`;
  const link = playing.linkKbps === undefined ? "" : ` over ${String(playing.linkKbps)} kb/s`;
  return `${playing.delivery}${rate}${link}`;
}

/** Whether the film plays, is paused, or waits for data it has not got (stalled). */
function stateOf(video: VideoElement | null): string {
  if (video === null) {
    return "";
  }
  if (video.ended) {
    return "ended";
  }
  if (video.paused) {
    return "paused";
  }
  return video.readyState < HAVE_FUTURE_DATA ? "stalled" : "playing";
}
