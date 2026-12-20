// SPDX-License-Identifier: MPL-2.0

// A microphone's level through the browser's Web Audio: the levelling a call sends, the meter the
// Talk button shows, and what the browser applied of its own processing. The levelling's
// arithmetic is the SDK's (together-voice-level.ts); its nodes and tracks are the browser's.
import {
  keepLast,
  levelOf,
  type MicrophoneMeasured,
  nextVoiceLevelling,
  noiseFloorOf,
  voiceGainHighestLooks,
  voiceLevelLookEveryMs,
  voiceLevellingAtStart,
} from "@orpheum/sdk/together-voice-level";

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
 * Looks at analyser's level every voiceLevelLookEveryMs and sets the gain from it by
 * nextVoiceLevelling, through setGain: what it sends and what it measured, as it last looked, until
 * stopped.
 */
function lookAndLevel(
  analyser: AnalyserNode,
  setGain: (gain: number) => void,
): Pick<LevelledMicrophone, "sentLevel" | "measure"> & { readonly stop: () => void } {
  const samples = new Float32Array(analyser.fftSize);
  let levelling = voiceLevellingAtStart;
  let level: number | undefined;
  let sent = 0;
  let gains: number[] = [];
  const looking = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    level = levelOf(samples);
    levelling = nextVoiceLevelling(levelling, level);
    setGain(levelling.gain);
    sent = Math.min(1, level * levelling.gain);
    gains = keepLast(gains, levelling.gain, voiceGainHighestLooks);
  }, voiceLevelLookEveryMs);
  return {
    sentLevel: () => sent,
    measure: () => {
      const floor = noiseFloorOf(levelling);
      return level === undefined
        ? {}
        : {
            levellingGain: toThreeFigures(levelling.gain),
            levellingGainHighest: toThreeFigures(Math.max(...gains)),
            microphoneLevel: toThreeFigures(level),
            ...(floor === undefined ? {} : { noiseFloor: toThreeFigures(floor) }),
          };
    },
    stop: () => {
      clearInterval(looking);
    },
  };
}

/**
 * Raises microphone through context: its source, a gain nextVoiceLevelling sets each look, and a
 * limiter, into a track of their own. A call sends that track while context runs, and the
 * microphone's own while it does not (iOS interrupts it as the microphone opens), so a stopped Web
 * Audio never silences anyone. Muting the microphone's track mutes both.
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
