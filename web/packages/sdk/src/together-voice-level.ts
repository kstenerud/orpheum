// SPDX-License-Identifier: MPL-2.0

/**
 * The level a speaking voice is raised to, as a root-mean-square from 0 to 1: about what a phone's
 * microphone with the browser's gain control gives, and what the owner's voice arrived at from an
 * iPhone (0.12) where his own, from Android with the browser's levelling off, arrived at 0.003-0.007
 * and could not be heard (the owner's test, 2026-10-08).
 */
export const voiceTargetLevel = 0.1;

/**
 * The level below which the microphone hears no voice, however quiet the room: a gain is never
 * raised for it, so silence is not pumped up into hiss. The owner's quiet Android voice was above it.
 */
export const voiceSpeechFloor = 0.002;

/**
 * How far above the room's noise floor a level must stand to count as speech: 12 dB, about four
 * times, within the 10–15 dB the research found for a speech detector. Below it is the room, a fan or
 * the film from the speakers, and the gain holds; counting all above voiceSpeechFloor as speech lifted
 * the room to the voice's loudness in every pause (the research on the room's noise, 2026-12-04, §3 A).
 */
const voiceSpeechAboveNoise: number = 10 ** (12 / 20);

/**
 * The loudest the gain lifts the room's noise floor, as a root-mean-square from 0 to 1: −50 dBFS,
 * the cap the browsers' own gain control (WebRTC's AGC2) keeps noise under, so a pause sends the room
 * no louder than that, or as it came where it is louder already (the research, §4.3, §5 step 2).
 */
export const voiceNoiseMost: number = 10 ** (-50 / 20);

/** The most a voice is raised: 30 times, about 30 dB, enough for 0.003 to reach the target. */
export const voiceGainMost = 30;

/**
 * The level below which the microphone gives no sound at all, −100 dBFS: a muted track, which sends
 * zeros. It neither moves the gain nor counts as the room, or a floor of nothing would let the room
 * count as speech as the microphone comes back.
 */
const voiceNoSound = 1e-5;

/** How often the microphone's level is looked at, in ms. */
export const voiceLevelLookEveryMs = 100;

/**
 * How much the gain rises at most at each look while someone speaks below the target: 6 dB a second,
 * the rate of the browsers' own gain control (WebRTC's AGC2), so 20 times takes some four seconds of
 * speech and a word does not jump; at 12 dB a second the room rose to a voice's loudness within
 * 2.4 s of each word (the research, §2.2, §5 step 2). It falls at once when a voice comes in loud.
 */
export const voiceGainRise: number = 10 ** ((6 / 20) * (voiceLevelLookEveryMs / 1000));

/**
 * How many looks the room's noise floor is the lowest level of: 3 s at voiceLevelLookEveryMs, long
 * enough that speech dips to the room between its words within it, short enough that a fan turned on
 * becomes the floor within seconds (the research on the room's noise, 2026-12-04, §5 step 2).
 */
const voiceNoiseFloorLooks = 30;

/** The levelling's state: its gain, and the levels it last looked at, from which the room's floor. */
export interface VoiceLevelling {
  /** The gain now, from 1 to voiceGainMost. */
  readonly gain: number;
  /** The levels of the last voiceNoiseFloorLooks looks that gave sound, oldest first. */
  readonly levels: readonly number[];
}

/** The levelling before it has looked: as the microphone comes, the room not yet heard. */
export const voiceLevellingAtStart: VoiceLevelling = { gain: 1, levels: [] };

/** The room's noise floor: the lowest level the levelling last looked at; undefined before any. */
export function noiseFloorOf(levelling: VoiceLevelling): number | undefined {
  return levelling.levels.length === 0 ? undefined : Math.min(...levelling.levels);
}

/**
 * The levelling at the next look, from the levelling now and the level the microphone gives (D262;
 * the owner's choice, 2026-10-08: the sender's own gain, the browser's processing off, since
 * Android's makes a call of voice). The gain moves toward the target only on speech, a level
 * voiceSpeechAboveNoise above the room's floor, rising by voiceGainRise at most, and holds while only
 * the room is heard; it falls at once when what it sends is louder than the target, and never lifts
 * the room's floor above voiceNoiseMost; always between 1 and voiceGainMost.
 */
export function nextVoiceLevelling(levelling: VoiceLevelling, level: number): VoiceLevelling {
  if (level < voiceNoSound) {
    return levelling;
  }
  const levels = keepLast(levelling.levels, level, voiceNoiseFloorLooks);
  const floor = Math.min(...levels);
  const most = Math.max(1, Math.min(voiceGainMost, voiceNoiseMost / floor));
  const held = Math.min(levelling.gain, most);
  const wanted = Math.min(most, Math.max(1, voiceTargetLevel / level));
  const isSpeech = level >= voiceSpeechFloor && level >= floor * voiceSpeechAboveNoise;
  if (wanted < held) {
    return { gain: wanted, levels };
  }
  return { gain: isSpeech ? Math.min(wanted, held * voiceGainRise) : held, levels };
}

/**
 * How many looks the levelling's highest gain is kept over: 10 s at voiceLevelLookEveryMs, one voice
 * call's report to the next, so a gain that rose in a pause between two reports is seen.
 */
export const voiceGainHighestLooks = 100;

/** values, then value, kept to the last count of them, oldest first. */
export function keepLast(values: readonly number[], value: number, count: number): number[] {
  return [...values, value].slice(-count);
}

/**
 * What the microphone's levelling and the browser did to it, as a voice call's report says (the
 * research on the room's noise, 2026-12-04, §5 step 1): each absent where there is none to say.
 */
export interface MicrophoneMeasured {
  /** The levelling's gain as last set, and its highest over voiceGainHighestLooks. */
  readonly levellingGain?: number;
  readonly levellingGainHighest?: number;
  /** The microphone's level before the levelling, a root-mean-square from 0 to 1, as last looked at. */
  readonly microphoneLevel?: number;
  /** The room's noise floor: the lowest level before the levelling over voiceNoiseFloorLooks. */
  readonly noiseFloor?: number;
  /**
   * Whether the browser applied its echo cancelling, noise suppression and gain control to the
   * microphone's track, where it says (getSettings).
   */
  readonly hasEchoCancellation?: boolean;
  readonly hasNoiseSuppression?: boolean;
  readonly hasAutoGainControl?: boolean;
}

/** The root-mean-square level of samples, 0 for none. */
export function levelOf(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const sample of samples) {
    sum += sample * sample;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * How often a played voice's level is looked at, in ms. A look sees the analyser's last 43 ms, so
 * looks this far apart see nearly all of it: at 200 ms they saw a fifth, in step with a sound that
 * came once a second, and a guest's page that played a beep at 0.27 said 0.016 for as long as the
 * call lasted (staging, 2026-11-30).
 */
export const playedLevelLookEveryMs = 50;

/**
 * The loudest read gave since it was last taken, looked at every playedLevelLookEveryMs: a call says
 * how it goes every ten seconds, and one look then would miss every word spoken between.
 */
export function loudestSinceTaken(read: () => number): {
  readonly take: () => number;
  readonly close: () => void;
} {
  let loudest = 0;
  const looking = setInterval(() => {
    loudest = Math.max(loudest, read());
  }, playedLevelLookEveryMs);
  return {
    take: () => {
      const taken = loudest;
      loudest = 0;
      return taken;
    },
    close: () => {
      clearInterval(looking);
    },
  };
}
