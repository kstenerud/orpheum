// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  VoiceBitrateFollower,
  voiceBitrates,
  voiceClearForMs,
  voiceCodecOrder,
  voiceLossReportOf,
  withOpusSettings,
} from "./together-voice-codec.ts";

const offer = [
  "v=0",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111 63 9",
  "a=rtpmap:111 opus/48000/2",
  "a=rtcp-fb:111 transport-cc",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "a=rtpmap:63 red/48000/2",
  "a=fmtp:63 111/111",
  "a=rtpmap:9 G722/8000",
  "",
].join("\r\n");

describe("voice's Opus settings (D262 §3)", () => {
  it("asks for FEC, DTX and 40 kbit/s in Opus's own line, keeping what it said", () => {
    const set = withOpusSettings(offer);
    expect(set).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=40000\r\n",
    );
    expect(set).toContain("a=fmtp:63 111/111\r\n");
    expect(set.split("\r\n")).toHaveLength(offer.split("\r\n").length + 1);
  });

  it("asks for 60 ms packets after Opus's line, or in place of the packet time it asked (D737 §1)", () => {
    expect(withOpusSettings(offer)).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=40000\r\na=ptime:60\r\n",
    );
    const asked = offer.replace("a=rtpmap:9 G722/8000", "a=rtpmap:9 G722/8000\r\na=ptime:20");
    const set = withOpusSettings(asked);
    expect(set).toContain("a=rtpmap:9 G722/8000\r\na=ptime:60\r\n");
    expect(set.match(/a=ptime:/gu)).toHaveLength(1);
  });

  it("adds Opus's line after its rtpmap where it had none, and leaves a description without Opus alone", () => {
    const bare = "m=audio 9 RTP/AVP 111\na=rtpmap:111 OPUS/48000/2\na=sendrecv\n";
    expect(withOpusSettings(bare)).toBe(
      "m=audio 9 RTP/AVP 111\na=rtpmap:111 OPUS/48000/2\na=fmtp:111 useinbandfec=1;usedtx=1;maxaveragebitrate=40000\na=ptime:60\na=sendrecv\n",
    );
    expect(withOpusSettings("m=audio 9 RTP/AVP 0\na=rtpmap:0 PCMU/8000\n")).toBe(
      "m=audio 9 RTP/AVP 0\na=rtpmap:0 PCMU/8000\n",
    );
  });
});

describe("voice's codec order (D262 §3)", () => {
  it("puts RED first and Opus next, the rest as listed", () => {
    const listed = [
      { mimeType: "audio/G722" },
      { mimeType: "audio/opus" },
      { mimeType: "audio/PCMU" },
      { mimeType: "audio/red" },
    ];
    expect(voiceCodecOrder(listed).map((codec) => codec.mimeType)).toEqual([
      "audio/red",
      "audio/opus",
      "audio/G722",
      "audio/PCMU",
    ]);
  });
});

describe("voice's bitrate as its partner reports loss (D737 §1)", () => {
  it("steps down at each report of 5% lost or more, to 16 kbit/s at the least", () => {
    const follower = new VoiceBitrateFollower();
    expect(follower.bitrate).toBe(40_000);
    expect(follower.follow({ fractionLost: 0.04, at: 1000 })).toBe(40_000);
    expect(follower.follow({ fractionLost: 0.12, at: 2000 })).toBe(24_000);
    expect(follower.follow({ fractionLost: 0.12, at: 2000 })).toBe(24_000);
    expect(follower.follow({ fractionLost: 0.05, at: 3000 })).toBe(16_000);
    expect(follower.follow({ fractionLost: 0.3, at: 4000 })).toBe(voiceBitrates.at(-1));
  });

  it("steps up once reports have stayed below 2% lost for 20 s, a worse one starting it again", () => {
    const follower = new VoiceBitrateFollower();
    follower.follow({ fractionLost: 0.1, at: 0 });
    follower.follow({ fractionLost: 0.1, at: 1 });
    expect(follower.follow({ fractionLost: 0, at: 1000 })).toBe(16_000);
    expect(follower.follow({ fractionLost: 0.03, at: 15_000 })).toBe(16_000);
    expect(follower.follow({ fractionLost: 0.01, at: 16_000 })).toBe(16_000);
    expect(follower.follow({ fractionLost: 0, at: 16_000 + voiceClearForMs - 1 })).toBe(16_000);
    expect(follower.follow({ fractionLost: 0, at: 16_000 + voiceClearForMs })).toBe(24_000);
    expect(follower.follow({ fractionLost: 0, at: 16_000 + 2 * voiceClearForMs })).toBe(40_000);
    expect(follower.follow({ fractionLost: 0, at: 16_000 + 4 * voiceClearForMs })).toBe(40_000);
  });

  it("reads the partner's report from the sender's audio remote-inbound-rtp, and none before one", () => {
    expect(
      voiceLossReportOf([
        { type: "outbound-rtp", kind: "audio", timestamp: 5 },
        { type: "remote-inbound-rtp", kind: "audio", fractionLost: 0.07, timestamp: 900 },
      ]),
    ).toEqual({ fractionLost: 0.07, at: 900 });
    expect(voiceLossReportOf([{ type: "remote-inbound-rtp", kind: "audio", timestamp: 900 }])).toBe(
      undefined,
    );
  });
});
