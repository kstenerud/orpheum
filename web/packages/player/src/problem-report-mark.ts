// SPDX-License-Identifier: MPL-2.0

/**
 * The moment a viewer opens Report a problem from the player (D898 §4): the opening sends its
 * video problemReportOpenedEvent, and the play reports (sound-report.ts) carry the moment with the
 * player's minute before it, whether or not the report is then sent. Imports nothing, so a page's
 * controls send it without hls.js (without-hls.ts).
 */

/** The event a video is sent when its viewer opens Report a problem. */
export const problemReportOpenedEvent = "orpheumproblemreportopened";

/** Sends video problemReportOpenedEvent: its viewer opens Report a problem now. */
export function markProblemReportOpened(video: Pick<EventTarget, "dispatchEvent">): void {
  video.dispatchEvent(new Event(problemReportOpenedEvent));
}
