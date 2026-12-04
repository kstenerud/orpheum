// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import {
  appliedProcessingOf,
  levelMicrophone,
  levelOf,
  loudestSinceTaken,
  mixToMono,
  nextVoiceLevelling,
  playedLevelLookEveryMs,
  voiceGainMost,
  voiceGainRise,
  voiceLevelLookEveryMs,
  voiceLevellingAtStart,
  voiceNoiseMost,
  voiceSpeechFloor,
  voiceTargetLevel,
  type VoiceLevelling,
} from "./together-voice-level.ts";

/** A level in dBFS as a root-mean-square from 0 to 1, and back. */
const fromDb = (db: number) => 10 ** (db / 20);
const toDb = (level: number) => 20 * Math.log10(level);

/** A quiet room: −80 dBFS. */
const quietRoom = fromDb(-80);

/**
 * Speech at level over room for looks: three looks of a word, then one of the room between words, as
 * speech dips to the room between its syllables.
 */
function speech(level: number, room: number, looks: number): number[] {
  return Array.from({ length: looks }, (_, look) => (look % 4 === 3 ? room : level));
}

/** The room alone at level, for looks. */
function silence(level: number, looks: number): number[] {
  return Array.from({ length: looks }, () => level);
}

/** Each look's level and what the levelling sends of it, from levelling, and the levelling after. */
function levelEach(
  levels: readonly number[],
  from: VoiceLevelling = voiceLevellingAtStart,
): { readonly sent: { level: number; gain: number }[]; readonly after: VoiceLevelling } {
  let levelling = from;
  const sent = levels.map((level) => {
    levelling = nextVoiceLevelling(levelling, level);
    return { level, gain: levelling.gain };
  });
  return { sent, after: levelling };
}

/** looksPerSecond: how many looks the levelling takes in a second. */
const looksPerSecond = 1000 / voiceLevelLookEveryMs;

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
    const { after: roomHeard } = levelEach(silence(quietRoom, 5));
    expect(nextVoiceLevelling(roomHeard, 0.005).gain).toBeCloseTo(voiceGainRise);
    const { after } = levelEach(speech(0.005, quietRoom, 100), roomHeard);
    expect(after.gain).toBeCloseTo(voiceTargetLevel / 0.005);
  });

  it("falls at once when a voice comes in loud, and never below 1", () => {
    const raised = { gain: 20, levels: silence(quietRoom, 5) };
    expect(nextVoiceLevelling(raised, 0.05).gain).toBeCloseTo(voiceTargetLevel / 0.05);
    expect(nextVoiceLevelling(raised, 0.5).gain).toBe(1);
  });

  it("never rises past the most, and holds while only the room is heard", () => {
    const { after } = levelEach(speech(voiceSpeechFloor, quietRoom, 150));
    expect(after.gain).toBe(voiceGainMost);
    const raised = { gain: 7, levels: silence(quietRoom, 5) };
    expect(nextVoiceLevelling(raised, voiceSpeechFloor / 2).gain).toBe(7);
  });

  it("holds its gain in a pause, so a fan's noise is not lifted to the voice's loudness (2026-12-04)", () => {
    // The research on the room's noise, §5 step 2: 5 s of speech, then 30 s of the room alone at
    // −45 dBFS, the fan heard through the speech too. What is sent in the pause stays 15 dB below
    // the speech and is never lifted above the room as it came.
    const room = fromDb(-45);
    const { sent: spoken, after } = levelEach(speech(fromDb(-25), room, 5 * looksPerSecond));
    const { sent: paused } = levelEach(silence(room, 30 * looksPerSecond), after);
    const speechSent = Math.max(...spoken.map(({ level, gain }) => level * gain));
    const pauseSent = Math.max(...paused.map(({ level, gain }) => level * gain));
    expect(toDb(pauseSent)).toBeLessThanOrEqual(toDb(speechSent) - 15);
    expect(pauseSent).toBeCloseTo(room);
  });

  it("never lifts the room's floor above −50 dBFS (2026-12-04)", () => {
    // A room at −52 dBFS, above the old speech floor, so the old levelling counted it as speech.
    const room = fromDb(-52);
    const { after } = levelEach(speech(0.02, room, 5 * looksPerSecond));
    const { sent: paused } = levelEach(silence(room, 30 * looksPerSecond), after);
    const pauseSent = Math.max(...paused.map(({ level, gain }) => level * gain));
    expect(toDb(pauseSent)).toBeLessThanOrEqual(toDb(voiceNoiseMost) + 1e-9);
  });

  it("still brings a quiet talker in a quiet room up to the speaking level (2026-12-04)", () => {
    const { sent } = levelEach(speech(0.005, quietRoom, 8 * looksPerSecond));
    const last = sent.findLast(({ level }) => level === 0.005);
    expect((last?.level ?? 0) * (last?.gain ?? 0)).toBeCloseTo(voiceTargetLevel);
  });

  it("rises by at most about 6 dB a second (2026-12-04)", () => {
    const { after } = levelEach(speech(0.005, quietRoom, looksPerSecond));
    expect(after.gain).toBeGreaterThan(1);
    expect(toDb(after.gain)).toBeLessThanOrEqual(6.5);
  });

  it("brings a loud voice down at once after a quiet one raised the gain (2026-12-04)", () => {
    const { after } = levelEach(speech(0.005, quietRoom, 10 * looksPerSecond));
    expect(after.gain).toBeGreaterThan(10);
    expect(nextVoiceLevelling(after, 0.5).gain).toBe(1);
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
