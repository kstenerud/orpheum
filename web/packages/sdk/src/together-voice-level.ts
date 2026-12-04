// SPDX-License-Identifier: MPL-2.0

/**
 * The level a speaking voice is raised to, as a root-mean-square from 0 to 1: about what a phone's
 * microphone with the browser's gain control gives, and what the owner's voice arrived at from an
 * iPhone (0.12) where his own, from Android with the browser's levelling off, arrived at 0.003-0.007
 * and could not be heard (the owner's test, 2026-10-08).
 */
export const voiceTargetLevel = 0.1;

/**
 * The level below which the microphone hears no voice, only the room: a gain is never raised for
 * it, so silence is not pumped up into hiss. The owner's quiet Android voice was above it.
 */
export const voiceSpeechFloor = 0.002;

/** The most a voice is raised: 30 times, about 30 dB, enough for 0.003 to reach the target. */
export const voiceGainMost = 30;

/**
 * How fast the gain rises at each look, while someone speaks below the target: by at most this
 * factor, so 20 times takes about two seconds and a word does not jump; it falls at once, to just
 * above the target, when a voice comes in loud.
 */
export const voiceGainRise = 1.15;

/** How often the microphone's level is looked at, in ms. */
export const voiceLevelLookEveryMs = 100;

/**
 * The gain for the next look, from the gain now and the level the microphone gives (D262; the
 * owner's choice, 2026-10-08: the sender's own gain, the browser's processing off, since Android's
 * makes a call of voice): toward the target while someone speaks, rising slowly and falling at once,
 * between 1 and voiceGainMost; held while only the room is heard.
 */
export function nextVoiceGain(gain: number, level: number): number {
  if (level < voiceSpeechFloor) {
    return gain;
  }
  const wanted = Math.min(voiceGainMost, Math.max(1, voiceTargetLevel / level));
  return wanted < gain ? wanted : Math.min(wanted, gain * voiceGainRise);
}

/**
 * How many looks the room's noise floor is the lowest level of: 3 s at voiceLevelLookEveryMs, long
 * enough that speech dips to the room between its words within it, short enough that a fan turned on
 * becomes the floor within seconds (the research on the room's noise, 2026-12-04, §5 step 2).
 */
export const voiceNoiseFloorLooks = 30;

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

/** What the browser applied of its own processing to microphone's track, where it says. */
export function appliedProcessingOf(
  microphone: Pick<MediaStream, "getAudioTracks">,
): Pick<MicrophoneMeasured, "hasEchoCancellation" | "hasNoiseSuppression" | "hasAutoGainControl"> {
  const settings = microphone.getAudioTracks()[0]?.getSettings();
  const hasEchoCancellation = isApplied(settings?.echoCancellation);
  const hasNoiseSuppression = isApplied(settings?.noiseSuppression);
  const hasAutoGainControl = isApplied(settings?.autoGainControl);
  return {
    ...(hasEchoCancellation === undefined ? {} : { hasEchoCancellation }),
    ...(hasNoiseSuppression === undefined ? {} : { hasNoiseSuppression }),
    ...(hasAutoGainControl === undefined ? {} : { hasAutoGainControl }),
  };
}

/**
 * Whether the browser applied a processing, as it says, undefined where it does not say: a newer
 * browser's echo cancelling says "all" or "remote-only" for on.
 */
function isApplied(said: boolean | string | undefined): boolean | undefined {
  return said === undefined ? undefined : said !== false;
}

/** value to three significant figures: what a log line needs, a quiet room's 0.0001 kept. */
function toThreeFigures(value: number): number {
  return Number(value.toPrecision(3));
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
 * Makes node mix whatever comes in to one channel: a voice is one, and a microphone that says it
 * has two with the voice in one alone, as some phones' do, otherwise reached its listener in one
 * ear (the owner's test, 2026-10-08: "her voice only came through my left earphone").
 */
export function mixToMono(
  node: Pick<AudioNode, "channelCount" | "channelCountMode" | "channelInterpretation">,
): void {
  Object.assign(node, {
    channelCount: 1,
    channelCountMode: "explicit",
    channelInterpretation: "speakers",
  });
}

/**
 * Reads microphone's level through context, a root-mean-square from 0 to 1, for the Talk button to
 * show the person their voice going out (D281 §7); undefined for a microphone with no track.
 */
export function meterMicrophone(
  microphone: MediaStream,
  context: AudioContext,
): { readonly read: () => number; readonly close: () => void } | undefined {
  if (microphone.getAudioTracks().length === 0) {
    return undefined;
  }
  const source = context.createMediaStreamSource(microphone);
  const analyser = context.createAnalyser();
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    read: () => {
      analyser.getFloatTimeDomainData(samples);
      return levelOf(samples);
    },
    close: () => {
      source.disconnect();
    },
  };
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

/** A microphone raised to a speaking level, and the track a call sends now. */
export interface LevelledMicrophone {
  /** The levelled track while Web Audio runs, the microphone's own while it does not. */
  readonly sentTrack: () => MediaStreamTrack;
  /** Has sender send sentTrack, switching as Web Audio stops and starts. */
  readonly follow: (sender: RTCRtpSender) => void;
  /**
   * The level it sends, as it last looked: the microphone's level raised by its gain, from 0 to 1,
   * which the Talk button's ring shows (D281 §7).
   */
  readonly sentLevel: () => number;
  /** The levelling's gain, the microphone's level before it and the room's floor, as last looked. */
  readonly measure: () => MicrophoneMeasured;
  readonly close: () => void;
}

/**
 * Looks at analyser's level every voiceLevelLookEveryMs and sets the gain from it by nextVoiceGain,
 * through setGain: what it sends and what it measured, as it last looked, until stopped.
 */
function lookAndLevel(
  analyser: AnalyserNode,
  setGain: (gain: number) => void,
): Pick<LevelledMicrophone, "sentLevel" | "measure"> & { readonly stop: () => void } {
  const samples = new Float32Array(analyser.fftSize);
  let gain = 1;
  let sent = 0;
  let levels: number[] = [];
  let gains: number[] = [];
  const looking = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const level = levelOf(samples);
    gain = nextVoiceGain(gain, level);
    setGain(gain);
    sent = Math.min(1, level * gain);
    levels = keepLast(levels, level, voiceNoiseFloorLooks);
    gains = keepLast(gains, gain, voiceGainHighestLooks);
  }, voiceLevelLookEveryMs);
  return {
    sentLevel: () => sent,
    measure: () =>
      levels.length === 0
        ? {}
        : {
            levellingGain: toThreeFigures(gain),
            levellingGainHighest: toThreeFigures(Math.max(...gains)),
            microphoneLevel: toThreeFigures(levels.at(-1) ?? 0),
            noiseFloor: toThreeFigures(Math.min(...levels)),
          },
    stop: () => {
      clearInterval(looking);
    },
  };
}

/**
 * Raises microphone through context: its source, a gain nextVoiceGain sets each look, and a limiter,
 * into a track of their own. A call sends that track while context runs, and the microphone's own
 * while it does not (iOS interrupts it as the microphone opens), so a stopped Web Audio never
 * silences anyone. Muting the microphone's track mutes both.
 */
export function levelMicrophone(
  microphone: MediaStream,
  context: AudioContext,
): LevelledMicrophone | undefined {
  const raw = microphone.getAudioTracks()[0];
  if (raw === undefined) {
    return undefined; // nothing to raise: the call sends what there is
  }
  const source = context.createMediaStreamSource(microphone);
  const analyser = context.createAnalyser();
  const gainNode = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  const destination = context.createMediaStreamDestination();
  mixToMono(gainNode);
  mixToMono(limiter);
  mixToMono(destination);
  source.connect(analyser);
  source.connect(gainNode).connect(limiter).connect(destination);
  const looks = lookAndLevel(analyser, (gain) => {
    gainNode.gain.value = gain;
  });
  const levelled = destination.stream.getAudioTracks()[0];
  const senders = new Set<RTCRtpSender>();
  const sentTrack = (): MediaStreamTrack =>
    context.state === "running" && levelled !== undefined ? levelled : raw;
  const switchTracks = (): void => {
    for (const sender of senders) {
      void sender.replaceTrack(sentTrack()).catch(() => undefined);
    }
  };
  context.addEventListener("statechange", switchTracks);
  return {
    sentTrack,
    sentLevel: looks.sentLevel,
    measure: looks.measure,
    follow: (sender) => {
      senders.add(sender);
    },
    close: () => {
      looks.stop();
      context.removeEventListener("statechange", switchTracks);
      source.disconnect();
      gainNode.disconnect();
      limiter.disconnect();
      levelled?.stop();
      senders.clear();
    },
  };
}
