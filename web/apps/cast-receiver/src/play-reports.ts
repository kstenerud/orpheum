// SPDX-License-Identifier: MPL-2.0

import { startPlayReports } from "@orpheum/player";
import { leavePlayback, sendReport, type Api, type LeftFor, type PlayReport } from "@orpheum/sdk";

/**
 * The receiver's reports of the playback it plays, to POST /playback/{token}/report, as a Play page
 * playing alone reports its own (cut-a §5): the receiver plays, so it reports (cast-to-device.md §4,
 * its Q2; D555 §1, §3), and the core takes a cast receiver's reports on its cast's film (D465 §2).
 * Without them the core never heard the film play: a Chromecast's film was never "being played", its
 * work never raised to a play's priority (staging, 2026-11-28, file 4445), nor its watching kept.
 * They are the player's one assembly, the Play page's (startPlayReports, playback-assembled-once.md
 * phase 2), with none of the page's own contexts.
 */

/**
 * Sends one report on the playback mediaToken names by the SDK's sender, the Play page's, so a
 * refusal is judged by its one rule (ReportRefused for good); the answer is dropped, a stop and a
 * lower quality not acted on yet (playback-assembled-once.md §1.2 items 1 and 2).
 */
async function sentDroppingTheAnswer(
  api: Api,
  mediaToken: string,
  report: PlayReport,
): Promise<void> {
  await sendReport(api, { mediaToken }, report);
}

/**
 * The playback reportPlaying reports: its token, where it started, whether its player failed, and
 * the link's speed as its player measures it.
 */
interface ReportedPlayback {
  readonly mediaToken: string;
  readonly startPositionMs: number;
  readonly hasFailed: () => boolean;
  /** The link's speed as the playback measures it, undefined until it can say; none where absent. */
  readonly readLinkKbps?: (() => number | undefined) | undefined;
}

/**
 * Reports what video does while it plays the playback mediaToken names, started at startPositionMs,
 * as the Play page's own reports (startPlayReports): its starts, pauses, seeks and end, each stall at
 * once (D247 §2), standstills, picture freezes and qualities its player gives up as unplayable, with
 * each report its player's steadiness, link spread, notes and frames, and the link's speed; where it
 * is every report interval while it plays and when its page is hidden. A playback whose player failed
 * (hasFailed) records no stall (D533 §3). A lower quality the core answers with is not moved to yet
 * (proposals-2026-12-02.md C, step 2).
 *
 * The receiver resumes by starting its player where the film resumes, so no seek of its is the
 * page's own resume, and each is reported; its reports are numbered from 1 for each reportPlaying.
 * The returned stopping lets go of the playback, saying why, as the Play page's does (D258 §2, D309
 * §7), so the core ends its work at once and not at its idle drop, and reports where it was left.
 */
export function reportPlaying(
  api: Api,
  video: HTMLVideoElement,
  playback: ReportedPlayback,
): (leftFor: LeftFor) => void {
  const { mediaToken } = playback;
  let reportSeq = 0;
  const reports = startPlayReports(
    video,
    {
      mediaToken,
      resumePositionMs: 0,
      startPositionMs: playback.startPositionMs,
      readLinkKbps: playback.readLinkKbps ?? (() => undefined),
      hasFailed: playback.hasFailed,
      numbering: () => {
        reportSeq += 1;
        return reportSeq;
      },
    },
    (report) => sentDroppingTheAnswer(api, mediaToken, report),
  );
  return (leftFor) => {
    leavePlayback(api, mediaToken, leftFor);
    reports.stop();
  };
}
