// SPDX-License-Identifier: MPL-2.0

import { VoiceBitrateFollower, voiceLossReportOf } from "@orpheum/sdk/together-voice-codec";

/**
 * Marks voice's packets high priority, and, where the browser can (Chrome, Safari), as expedited
 * for the network (DSCP EF), which a home router or Wi-Fi that honours it sends ahead of the film
 * (D262 §3). A browser that refuses the change sends voice as before.
 */
export function markHighPriority(senders: readonly RTCRtpSender[]): void {
  for (const sender of senders) {
    const parameters = sender.getParameters();
    for (const encoding of parameters.encodings) {
      Object.assign(encoding, { priority: "high", networkPriority: "high" });
    }
    void sender.setParameters(parameters).catch(() => undefined);
  }
}

/** How often a call's sender reads its partner's reports of loss (D737 §1); RTCP sends one every few seconds. */
export const voiceLossLookEveryMs = 2000;

/** What following loss needs of a call's sender. */
export type LossFollowedSender = Pick<RTCRtpSender, "getStats" | "getParameters" | "setParameters">;

/**
 * Every voiceLossLookEveryMs, reads the partner's last report of loss from sender's statistics and
 * holds sender to the bitrate VoiceBitrateFollower makes of it (D737 §1), until the returned stop.
 * A change the browser refuses, as one made while another is under way, is tried at the next look.
 */
export function followLoss(sender: LossFollowedSender): () => void {
  const follower = new VoiceBitrateFollower();
  let held = follower.bitrate;
  const look = (): void => {
    void sender
      .getStats()
      .then(async (stats) => {
        const reports: Record<string, unknown>[] = [];
        stats.forEach((report: Record<string, unknown>) => {
          reports.push({ ...report });
        });
        const report = voiceLossReportOf(reports);
        const bitrate = report === undefined ? follower.bitrate : follower.follow(report);
        if (bitrate === held) {
          return;
        }
        const parameters = sender.getParameters();
        for (const encoding of parameters.encodings) {
          encoding.maxBitrate = bitrate;
        }
        await sender.setParameters(parameters);
        held = bitrate;
      })
      .catch(() => undefined);
  };
  const looking = setInterval(look, voiceLossLookEveryMs);
  return () => {
    clearInterval(looking);
  };
}
