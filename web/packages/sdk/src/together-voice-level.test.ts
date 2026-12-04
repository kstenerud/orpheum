// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import {
  appliedProcessingOf,
  levelMicrophone,
  levelOf,
  loudestSinceTaken,
  mixToMono,
  nextVoiceGain,
  playedLevelLookEveryMs,
  voiceGainMost,
  voiceGainRise,
  voiceLevelLookEveryMs,
  voiceSpeechFloor,
  voiceTargetLevel,
} from "./together-voice-level.ts";

/** An audio context whose microphone gives, at each look, the next of levels as a steady sample. */
function fakeLevelling(levels: number[]) {
  const node = () => ({ connect: (next: unknown) => next, disconnect: () => undefined });
  const gain = { ...node(), gain: { value: 1 } };
  const context = {
    state: "running",
    createMediaStreamSource: node,
    createAnalyser: () => ({
      ...node(),
      fftSize: 4,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(levels.shift() ?? 0),
    }),
    createGain: () => gain,
    createDynamicsCompressor: () => ({
      ...node(),
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
    }),
    createMediaStreamDestination: () => ({
      ...node(),
      stream: { getAudioTracks: () => [{ stop: () => undefined }] },
    }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as AudioContext;
  const settings = { echoCancellation: "remote-only", noiseSuppression: false };
  const microphone = {
    getAudioTracks: () => [{ getSettings: () => settings }],
  } as unknown as MediaStream;
  return { context, microphone, gain };
}

describe("what the levelling says of itself (the research on the room's noise, 2026-12-04, §5 step 1)", () => {
  it("says nothing before it first looks", () => {
    const { context, microphone } = fakeLevelling([]);
    const levelled = levelMicrophone(microphone, context);
    expect(levelled?.measure()).toEqual({});
    levelled?.close();
  });

  it("says its gain now and its highest, the microphone's level before it and the room's floor", () => {
    vi.useFakeTimers();
    try {
      // A quiet room, a word, the room again, and the word's end.
      const { context, microphone, gain } = fakeLevelling([0.0001, 0.02, 0.0002, 0.004]);
      const levelled = levelMicrophone(microphone, context);
      const gains: number[] = [];
      for (let look = 0; look < 4; look++) {
        vi.advanceTimersByTime(voiceLevelLookEveryMs);
        gains.push(gain.gain.value);
      }
      const threeFigures = (value: number) => Number(value.toPrecision(3));
      expect(levelled?.measure()).toEqual({
        levellingGain: threeFigures(gain.gain.value),
        levellingGainHighest: threeFigures(Math.max(...gains)),
        microphoneLevel: 0.004,
        noiseFloor: 0.0001,
      });
      expect(Math.max(...gains)).toBeGreaterThan(1); // the word raised it
      levelled?.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads what the browser applied of its own processing, absent where it does not say", () => {
    const { microphone } = fakeLevelling([]);
    // A newer browser's echo cancelling says how it cancels for on.
    expect(appliedProcessingOf(microphone)).toStrictEqual({
      hasEchoCancellation: true,
      hasNoiseSuppression: false,
    });
    expect(appliedProcessingOf({ getAudioTracks: () => [] })).toEqual({});
  });
});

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
