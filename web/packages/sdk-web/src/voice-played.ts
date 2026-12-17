// SPDX-License-Identifier: MPL-2.0

import {
  levelOf as levelOfSamples,
  loudestSinceTaken,
  refusedPlaybackOf,
  type VoicePlayback,
} from "@orpheum/sdk";

import { mixToMono } from "./voice-web-audio.ts";

// Where another person's voice plays in the browser: through Web Audio at the person's gain while it
// runs, through its audio element while it does not, and the voices waiting for a tap to play.

/**
 * The voices the browser refused to play for want of a tap, while Web Audio does not run either, and
 * who waits on them: the page asks its person for a tap, and the tap plays them (the owner's test,
 * 2026-10-11, where an iPhone heard no one until it pressed Talk itself). Web Audio that ran and
 * stopped, as an iPhone's does for a phone call, waits for one too (the owner, 2026-10-13: "if audio
 * gets taken by a phone call, they have to tap again").
 */
export class TapWaiting {
  readonly #context: () => Pick<AudioContext, "state" | "resume"> | undefined;
  readonly #retries = new Map<HTMLMediaElement, () => void>();
  readonly #listeners = new Set<() => void>();
  #hasRun = false;

  constructor(context: () => Pick<AudioContext, "state" | "resume"> | undefined) {
    this.#context = context;
  }

  /**
   * Whether a voice waits for a tap: one refused, with Web Audio not running to play it, or Web
   * Audio that ran stopped since, though not closed.
   */
  readonly isWaiting = (): boolean => {
    const state = this.#context()?.state;
    const isStopped = this.#hasRun && state !== undefined && state !== "closed";
    return state !== "running" && (this.#retries.size > 0 || isStopped);
  };

  readonly isRefused = (element: HTMLMediaElement): boolean => this.#retries.has(element);

  /** Whether a voice's element was refused: silence though Web Audio runs (refusedPlaybackOf). */
  readonly hasRefused = (): boolean => this.#retries.size > 0;

  readonly refused = (element: HTMLMediaElement, retry: () => void): void => {
    this.#retries.set(element, retry);
    this.changed();
  };

  readonly forget = (element: HTMLMediaElement): void => {
    if (this.#retries.delete(element)) {
      this.changed();
    }
  };

  /** From a tap: Web Audio resumed, and every refused voice played again. */
  readonly playNow = (): void => {
    void this.#context()
      ?.resume()
      .catch(() => undefined);
    for (const retry of [...this.#retries.values()]) {
      retry();
    }
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Tells the listeners: a voice was refused or played, or Web Audio's state changed. */
  readonly changed = (): void => {
    this.#hasRun ||= this.#context()?.state === "running";
    for (const listener of this.#listeners) {
      listener();
    }
  };
}

/** Where the other's voice plays, at a gain the person sets, and how it plays now. */
export interface PlayedVoice {
  readonly setGain: (gain: number) => void;
  readonly playback: () => VoicePlayback;
  /** The loudest Web Audio played of it since last asked, 0 while its element plays it. */
  readonly playedLevel: () => number;
  readonly stop: () => void;
}

/** How a voice plays through context now: Web Audio while it runs, its element otherwise. */
export function playbackOf(context: Pick<AudioContext, "state"> | undefined): VoicePlayback {
  // Safari's "interrupted" is not in the type: iOS sets it as the microphone opens.
  const state: string | undefined = context?.state;
  switch (state) {
    case "running":
      return "webAudio";
    case "suspended":
      return "elementSuspended";
    case "interrupted":
      return "elementInterrupted";
    case "closed":
      return "elementClosed";
    case undefined:
    default:
      return "element";
  }
}

/**
 * Where a voice at gain plays as playback says: through Web Audio, at the gain, its element muted;
 * or through its element, no louder than it came, Web Audio silent so it is never heard twice.
 */
export function routeOf(
  playback: VoicePlayback,
  gain: number,
): {
  readonly isElementMuted: boolean;
  readonly elementVolume: number;
  readonly webAudioGain: number;
} {
  const isMixed = playback === "webAudio";
  return {
    isElementMuted: isMixed,
    elementVolume: Math.min(1, gain),
    webAudioGain: isMixed ? gain : 0,
  };
}

/**
 * The loudest context played of what leaves played since last taken, measured after its gain: what
 * was played, not what came (VoiceCallStats.playedLevel). Nothing while context does not run.
 */
function meterPlayed(
  played: AudioNode,
  context: AudioContext,
): ReturnType<typeof loudestSinceTaken> {
  const analyser = context.createAnalyser();
  played.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return loudestSinceTaken(() => {
    if (playbackOf(context) !== "webAudio") {
      return 0; // a context that does not run keeps its last samples
    }
    analyser.getFloatTimeDomainData(samples);
    return levelOfSamples(samples);
  });
}

/**
 * Plays stream through a gain node of context, one per remote voice (watch-together.md: per-source
 * gain), while the context runs, and through its audio element while it does not, switching as the
 * context's state changes. iOS suspends or interrupts the context as the microphone opens, and a
 * voice that went only to Web Audio was then heard by no one: an iPhone and an Android phone
 * connected and neither heard the other (the owner's test, 2026-10-08). Chrome plays a remote
 * stream into Web Audio only while a media element holds it too, so a muted one does.
 */
export function playVoice(
  stream: MediaStream,
  context: AudioContext | undefined,
  waiting: TapWaiting,
): PlayedVoice {
  const element = new Audio();
  element.srcObject = stream;
  // A browser that refuses it for want of a tap, as an iPhone's did while its Web Audio waited for
  // one, plays no voice at all: it waits for the tap TapWaiting asks for (the owner's test,
  // 2026-10-11).
  const tryPlay = (): void => {
    element.play().then(
      () => {
        waiting.forget(element);
      },
      () => {
        waiting.refused(element, tryPlay);
      },
    );
  };
  tryPlay();
  let gain = 1;
  let nodes: { readonly source: AudioNode; readonly gainNode: GainNode } | undefined;
  let played: ReturnType<typeof loudestSinceTaken> | undefined;
  if (context !== undefined) {
    nodes = { source: context.createMediaStreamSource(stream), gainNode: context.createGain() };
    // One channel, which the destination plays in both ears: a voice sent as two, one of them
    // silent, reached one ear alone (the owner's test, 2026-10-08).
    mixToMono(nodes.gainNode);
    nodes.source.connect(nodes.gainNode).connect(context.destination);
    played = meterPlayed(nodes.gainNode, context);
  }
  const route = (): void => {
    const routed = routeOf(playbackOf(context), gain);
    element.muted = routed.isElementMuted;
    element.volume = routed.elementVolume;
    if (nodes !== undefined) {
      nodes.gainNode.gain.value = routed.webAudioGain;
    }
  };
  route();
  context?.addEventListener("statechange", route);
  return {
    setGain: (next) => {
      gain = next;
      route();
    },
    playback: () => refusedPlaybackOf(playbackOf(context), waiting.isRefused(element)),
    playedLevel: () => played?.take() ?? 0,
    stop: () => {
      played?.close();
      waiting.forget(element);
      context?.removeEventListener("statechange", route);
      nodes?.source.disconnect();
      nodes?.gainNode.disconnect();
      element.srcObject = null;
    },
  };
}
