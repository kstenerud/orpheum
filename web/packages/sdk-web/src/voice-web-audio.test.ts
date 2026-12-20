// SPDX-License-Identifier: MPL-2.0

import { voiceLevelLookEveryMs } from "@orpheum/sdk/together-voice-level";
import { describe, expect, it, vi } from "vitest";

import { appliedProcessingOf, levelMicrophone, mixToMono } from "./voice-web-audio.ts";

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
