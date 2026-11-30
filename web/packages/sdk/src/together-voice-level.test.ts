// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import {
  levelOf,
  loudestSinceTaken,
  mixToMono,
  nextVoiceGain,
  playedLevelLookEveryMs,
  voiceGainMost,
  voiceGainRise,
  voiceSpeechFloor,
  voiceTargetLevel,
} from "./together-voice-level.ts";

describe("raising a quiet microphone to a speaking level", () => {
  it("rises toward the gain the target needs, slowly, for a quiet voice", () => {
    // The owner's Android voice arrived at 0.005: it needs 20 times, reached a step at a time.
    expect(nextVoiceGain(1, 0.005)).toBeCloseTo(voiceGainRise);
    let gain = 1;
    for (let look = 0; look < 40; look++) {
      gain = nextVoiceGain(gain, 0.005);
    }
    expect(gain).toBeCloseTo(voiceTargetLevel / 0.005);
  });

  it("falls at once when a voice comes in loud, and never below 1", () => {
    expect(nextVoiceGain(20, 0.05)).toBeCloseTo(voiceTargetLevel / 0.05);
    expect(nextVoiceGain(20, 0.5)).toBe(1);
  });

  it("never rises past the most, and holds while only the room is heard", () => {
    let gain = 1;
    for (let look = 0; look < 100; look++) {
      gain = nextVoiceGain(gain, voiceSpeechFloor);
    }
    expect(gain).toBe(voiceGainMost);
    expect(nextVoiceGain(7, voiceSpeechFloor / 2)).toBe(7);
  });

  it("measures a level as the samples' root mean square", () => {
    expect(levelOf(new Float32Array([0.1, -0.1, 0.1, -0.1]))).toBeCloseTo(0.1);
    expect(levelOf(new Float32Array([]))).toBe(0);
  });
});

describe("a voice's channels", () => {
  it("are mixed to one, which plays in both ears", () => {
    const node: {
      channelCount: number;
      channelCountMode: ChannelCountMode;
      channelInterpretation: ChannelInterpretation;
    } = { channelCount: 2, channelCountMode: "max", channelInterpretation: "discrete" };
    mixToMono(node);
    expect(node).toEqual({
      channelCount: 1,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
    });
  });
});

describe("the loudest a voice played since it was last said", () => {
  it("is looked at often enough that an analyser's 43 ms of samples miss little between looks", () => {
    expect(playedLevelLookEveryMs).toBeLessThanOrEqual(50);
  });

  it("is the loudest look since it was taken, and starts again from nothing", () => {
    vi.useFakeTimers();
    try {
      const looks = [0.02, 0.3, 0.05, 0.01];
      const played = loudestSinceTaken(() => looks.shift() ?? 0);
      vi.advanceTimersByTime(3 * playedLevelLookEveryMs);
      // A word between two reports is heard of, though the last look before the report was quiet.
      expect(played.take()).toBe(0.3);
      vi.advanceTimersByTime(playedLevelLookEveryMs);
      expect(played.take()).toBe(0.01);
      expect(played.take()).toBe(0);
      played.close();
      looks.push(0.9);
      vi.advanceTimersByTime(playedLevelLookEveryMs);
      expect(played.take()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
