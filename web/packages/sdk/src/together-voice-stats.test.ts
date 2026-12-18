// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { refusedPlaybackOf, voiceCallStatsOf } from "./together-voice-stats.ts";

describe("a voice's playback, its element refused to play", () => {
  it("says so, Web Audio running or not, which Chrome then feeds nothing", () => {
    expect(refusedPlaybackOf("webAudio", false)).toBe("webAudio");
    expect(refusedPlaybackOf("elementSuspended", true)).toBe("elementBlocked");
    // An Android guest heard no one while this read "webAudio" (the owner's test, 2026-12-15).
    expect(refusedPlaybackOf("webAudio", true)).toBe("webAudioElementBlocked");
  });
});

describe("a voice call's statistics (D262 §1)", () => {
  it("are read from the audio's reports and the chosen pair's local candidate", () => {
    const stats = voiceCallStatsOf(
      [
        {
          type: "inbound-rtp",
          kind: "audio",
          jitterBufferDelay: 90,
          jitterBufferTargetDelay: 88,
          jitterBufferEmittedCount: 100,
          totalSamplesReceived: 10_000,
          concealedSamples: 600,
          silentConcealedSamples: 170,
          packetsLost: 31,
          packetsReceived: 1200,
          packetsDiscarded: 9,
          fecPacketsReceived: 4,
          totalAudioEnergy: 0.32,
          totalSamplesDuration: 20,
        },
        { type: "media-source", kind: "audio", totalAudioEnergy: 0.02, totalSamplesDuration: 20 },
        { type: "outbound-rtp", kind: "audio", targetBitrate: 24_000 },
        { type: "remote-inbound-rtp", kind: "audio", roundTripTime: 0.34, fractionLost: 0.07 },
        { type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "L1" },
        { type: "local-candidate", id: "L1", candidateType: "relay", relayProtocol: "tcp" },
      ],
      "elementInterrupted",
      0.0714,
    );
    expect(stats).toEqual({
      roundTripMs: 340,
      jitterBufferMs: 900,
      jitterBufferTargetMs: 880,
      concealedShare: 0.043,
      packetsLost: 31,
      packetsReceived: 1200,
      sentLossShare: 0.07,
      packetsLate: 9,
      fecPackets: 4,
      path: "tcp",
      receivedLevel: 0.126,
      sentLevel: 0.032,
      sentKbps: 24,
      playback: "elementInterrupted",
      playedLevel: 0.071,
    });
  });

  it("say a direct path, and nothing measured, before the call carries sound", () => {
    expect(voiceCallStatsOf([], "webAudio", 0)).toEqual({
      roundTripMs: 0,
      jitterBufferMs: 0,
      jitterBufferTargetMs: 0,
      concealedShare: 0,
      packetsLost: 0,
      packetsReceived: 0,
      sentLossShare: 0,
      packetsLate: 0,
      fecPackets: 0,
      path: "direct",
      receivedLevel: 0,
      sentLevel: 0,
      sentKbps: 0,
      playback: "webAudio",
      playedLevel: 0,
    });
  });
});
