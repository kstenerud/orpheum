// SPDX-License-Identifier: MPL-2.0

import { playerMovedSoundEvent, type SoundMoved } from "@orpheum/sdk/together-player-events";
import Hls, { PlaylistLevelType } from "hls.js";
import type {
  FragBufferedData,
  FragmentLoaderConstructor,
  FragmentLoaderContext,
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from "hls.js";
import type { MediaElement } from "@orpheum/sdk/media-element";

/**
 * Moving a chunked playback's sound earlier than its picture, for a device that plays its sound
 * late: the owner's TCL TV, in TV Bro, half a second (2026-10-24). A sound can be held back by Web
 * Audio, but never played sooner, so the sound's own chunks are moved: each sound fragment's decode
 * time (its tfdt) is taken back by the shift before hls.js reads it, and hls.js, which places the
 * sound by the picture's initPTS, buffers it that much earlier. A film played as its own file has
 * no chunks of its own sound, and is not moved.
 */

/** hls.js's events, by their names. */
const HlsEvents = Hls.Events;

/** The longest a sound may be moved earlier, in milliseconds. */
const longestSoundShiftMs = 2000;

/**
 * A chunked playback's way to move its sound earlier, by ms from 0: how far it is moved now, and a
 * move, which says whether it threw the sound loaded away to load it again at the new move.
 */
interface AudioShift {
  readonly earlierMs: () => number;
  readonly setEarlierMs: (ms: number) => boolean;
}

/** Each element's chunked playback's shift, while one plays it. */
const shiftByElement = new WeakMap<MediaElement, AudioShift>();

/** How much earlier each element's sound is wanted, kept for the next playback made on it. */
const wantedByElement = new WeakMap<MediaElement, number>();

/**
 * What moved each element's sound to where it is wanted now, for the log of its next move: a move
 * made before a Watch Together player listened is told no one, and the next says where its from
 * came from.
 */
const whyWantedByElement = new WeakMap<MediaElement, SoundMoved["why"]>();

/**
 * Why a sound is moved, the latency Web Audio reports then, where the sound is through it, and the
 * latency the device remembered as its levelling began, where it remembered one.
 */
export interface SoundMoveCause {
  readonly why: SoundMoved["why"];
  readonly latencyMs?: number | undefined;
  readonly rememberedMs?: number | undefined;
}

/**
 * Moves element's sound earlier by ms, from 0 to longestSoundShiftMs, now and for any chunked
 * playback made on it after; whether a playback on it can (canMoveSoundEarlier). A move that
 * changes it is told the element (playerMovedSoundEvent) with its cause, for a Watch Together
 * player's log: from where to where, why, what moved it to where it moved from, the latency the
 * device remembered, and whether the playback threw its sound away.
 */
export function moveSoundEarlier(
  element: MediaElement,
  ms: number,
  cause: SoundMoveCause = { why: "offset" },
): void {
  const earlierMs = Math.min(Math.max(ms, 0), longestSoundShiftMs);
  const playback = shiftByElement.get(element);
  const fromMs = playback?.earlierMs() ?? wantedByElement.get(element) ?? 0;
  wantedByElement.set(element, earlierMs);
  const isFlushed = playback?.setEarlierMs(earlierMs) ?? false;
  if (earlierMs === fromMs) {
    return;
  }
  const fromWhy = whyWantedByElement.get(element);
  whyWantedByElement.set(element, cause.why);
  const moved = soundMoved({ fromMs, earlierMs, isFlushed, fromWhy }, cause);
  element.dispatchEvent(new CustomEvent(playerMovedSoundEvent, { detail: moved }));
}

/**
 * How much earlier element's sound is moved now, in milliseconds: its chunked playback's shift, or
 * the move wanted for the next one; 0 for none.
 */
export function soundEarlierMsOf(element: MediaElement): number {
  return shiftByElement.get(element)?.earlierMs() ?? wantedByElement.get(element) ?? 0;
}

/** A move as it is told: from and to, whether it threw the sound away, and its cause. */
function soundMoved(
  move: {
    readonly fromMs: number;
    readonly earlierMs: number;
    readonly isFlushed: boolean;
    readonly fromWhy: SoundMoved["why"] | undefined;
  },
  cause: SoundMoveCause,
): SoundMoved {
  const { fromWhy } = move;
  const { why, latencyMs, rememberedMs } = cause;
  return {
    earlierFromMs: move.fromMs,
    earlierMs: move.earlierMs,
    why,
    isFlushed: move.isFlushed,
    ...(latencyMs === undefined ? {} : { latencyMs }),
    ...(fromWhy === undefined ? {} : { fromWhy }),
    ...(rememberedMs === undefined ? {} : { rememberedMs }),
  };
}

/** Whether element plays a chunked playback whose sound can be moved earlier. */
export function canMoveSoundEarlier(element: MediaElement): boolean {
  return shiftByElement.has(element);
}

/** The box path to a fragment's decode time: moof, traf, tfdt. */
const tfdtPath = ["moof", "traf", "tfdt"] as const;

/** The box path to a track's timescale in an init segment: moov, trak, mdia, mdhd. */
const mdhdPath = ["moov", "trak", "mdia", "mdhd"] as const;

/** The offset of the payload of the first box at path within view, or undefined where there is none. */
function payloadAt(
  view: DataView,
  path: readonly string[],
  within: { readonly from: number; readonly to: number } = { from: 0, to: view.byteLength },
): number | undefined {
  const { to } = within;
  let offset = within.from;
  while (offset + 8 <= to) {
    let size = view.getUint32(offset);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > to) {
        return undefined;
      }
      size = Number(view.getBigUint64(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) {
      return undefined;
    }
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    if (type === path[0]) {
      return path.length === 1
        ? offset + header
        : payloadAt(view, path.slice(1), { from: offset + header, to: offset + size });
    }
    offset += size;
  }
  return undefined;
}

/** The timescale of the first track an init segment describes, or undefined where it says none. */
export function timescaleOf(init: ArrayBuffer): number | undefined {
  const view = new DataView(init);
  const at = payloadAt(view, mdhdPath);
  if (at === undefined) {
    return undefined;
  }
  // A full box: version 1 has 64-bit times before the timescale, version 0 32-bit ones.
  const at2 = view.getUint8(at) === 1 ? at + 4 + 16 : at + 4 + 8;
  return at2 + 4 <= view.byteLength ? view.getUint32(at2) : undefined;
}

/**
 * Takes a fragment's decode time back by units of its timescale, never below 0, in place; a
 * fragment with no tfdt is left as it is.
 */
export function shiftDecodeTime(fragment: ArrayBuffer, units: number): void {
  const view = new DataView(fragment);
  const at = payloadAt(view, tfdtPath);
  if (at === undefined || units <= 0) {
    return;
  }
  if (view.getUint8(at) === 1) {
    const time = view.getBigUint64(at + 4);
    const by = BigInt(Math.round(units));
    view.setBigUint64(at + 4, time > by ? time - by : 0n);
  } else {
    const time = view.getUint32(at + 4);
    view.setUint32(at + 4, Math.max(0, time - Math.round(units)));
  }
}

/** The loader class hls.js makes its loaders from: its default, for any context. */
type LoaderClass = new (config: HlsConfig) => Loader<LoaderContext>;

/** What a sound fragment's loader keeps between its fragments: the sound's timescale, once known. */
interface SoundTimescale {
  units: number | undefined;
}

/**
 * The shift each sound fragment was moved by as it arrived, by its fragment: one that arrived before
 * a change and is buffered after its flush is still at the shift before, and leaves a hole in the
 * sound alone where it meets the next, which hls.js, counting it buffered, never fills (a scrub's
 * moves, reproduced 2026-12-31).
 */
const shiftOfFragment = new WeakMap<object, number>();

/**
 * Moves a fragment's data as it arrives, when it is a sound's: its init segment says the sound's
 * timescale, and each fragment after is taken back by earlierMs of it, kept as its shift.
 */
function shiftOnArrival(
  context: FragmentLoaderContext,
  data: unknown,
  shift: { readonly timescale: SoundTimescale; readonly earlierMs: () => number },
): void {
  if (context.frag.type !== PlaylistLevelType.AUDIO || !(data instanceof ArrayBuffer)) {
    return;
  }
  if (context.frag.sn === "initSegment") {
    // eslint-disable-next-line no-param-reassign -- the timescale this loader keeps
    shift.timescale.units = timescaleOf(data) ?? shift.timescale.units;
  } else if (shift.timescale.units !== undefined) {
    const earlierMs = shift.earlierMs();
    shiftDecodeTime(data, (earlierMs / 1000) * shift.timescale.units);
    shiftOfFragment.set(context.frag, earlierMs);
  }
}

/**
 * hls.js's callbacks for one load, told of it as its own context (a fragment's, a playlist's): the
 * wrapped loader, made for any context, answers with the one it was given.
 */
export function forItsContext<Context extends LoaderContext>(
  context: Context,
  callbacks: LoaderCallbacks<Context>,
  onArrival: (data: unknown) => void,
): LoaderCallbacks<LoaderContext> {
  const { onAbort, onProgress } = callbacks;
  return {
    // eslint-disable-next-line max-params -- hls.js's LoaderOnSuccess
    onSuccess: (response, stats, _context, networkDetails) => {
      onArrival(response.data);
      callbacks.onSuccess(response, stats, context, networkDetails);
    },
    // eslint-disable-next-line max-params -- hls.js's LoaderOnError
    onError: (error, _context, networkDetails, stats) => {
      callbacks.onError(error, context, networkDetails, stats);
    },
    onTimeout: (stats, _context, networkDetails) => {
      callbacks.onTimeout(stats, context, networkDetails);
    },
    ...(onAbort === undefined
      ? {}
      : {
          onAbort: (stats, _context, networkDetails) => {
            onAbort(stats, context, networkDetails);
          },
        }),
    ...(onProgress === undefined
      ? {}
      : {
          // eslint-disable-next-line max-params -- hls.js's LoaderOnProgress
          onProgress: (stats, _context, data, networkDetails) => {
            onProgress(stats, context, data, networkDetails);
          },
        }),
  };
}

/**
 * A fragment loader that moves the sound's fragments earlier by earlierMs() as they arrive, reading
 * the sound's timescale from its init segment; every other fragment, and a sound whose timescale
 * is not yet known, arrives as it is. It wraps loaderClass, hls.js's own loader, and forwards the
 * rest.
 */
export function shiftingFragmentLoader(
  loaderClass: LoaderClass,
  earlierMs: () => number,
): FragmentLoaderConstructor {
  const shift = { timescale: { units: undefined }, earlierMs };
  return class ShiftingFragmentLoader implements Loader<FragmentLoaderContext> {
    context: FragmentLoaderContext | null = null;

    private readonly inner: Loader<LoaderContext>;

    constructor(config: HlsConfig) {
      this.inner = new loaderClass(config);
    }

    get stats(): LoaderStats {
      return this.inner.stats;
    }

    destroy(): void {
      this.inner.destroy();
    }

    abort(): void {
      this.inner.abort();
    }

    getCacheAge(): number | null {
      return this.inner.getCacheAge?.() ?? null;
    }

    getResponseHeader(name: string): string | null {
      return this.inner.getResponseHeader?.(name) ?? null;
    }

    load(
      context: FragmentLoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<FragmentLoaderContext>,
    ): void {
      this.context = context;
      this.inner.load(
        context,
        config,
        forItsContext(context, callbacks, (data) => {
          shiftOnArrival(context, data, shift);
        }),
      );
    }
  };
}

/**
 * Seeks element to where it stands, once its sound is thrown away mid-play, so hls.js loads the
 * sound again at the playhead and the browser's pipeline starts over: without it the owner's TCL TV
 * casting (CrKey 1.56) stood still with no sound buffered and none asked for, until a skip back
 * (production, 2026-12-25; idiosyncrasies.md, "A sound flushed mid-play is never loaded again").
 * An element with no film yet has no place to seek to, and loads the sound from its start anyway.
 */
function seekInPlace(element: MediaElement): void {
  // HAVE_NOTHING, by its number: not every DOM a test runs in defines the name.
  if (element.readyState === 0) {
    return;
  }
  // eslint-disable-next-line no-self-assign, no-param-reassign -- a seek to the playhead itself
  element.currentTime = element.currentTime;
}

/**
 * One chunked playback's shift of its sound: what its fragment loader reads (shiftingFragmentLoader),
 * and, once attached to its hls.js and element, what moveSoundEarlier sets. A change throws the
 * sound's buffer away and, once thrown, seeks in place, so the sound loads again at its new time.
 */
export class SoundShift {
  /** How much earlier the sound is moved, in ms. */
  earlierMs = 0;

  /**
   * Lets element's sound be moved earlier while hls plays it, starting where it is wanted; returns
   * the stop. A sound fragment buffered at a shift not the current one is thrown away with the rest.
   */
  attach(hls: Pick<Hls, "trigger" | "once" | "on" | "off">, element: MediaElement): () => void {
    this.earlierMs = wantedByElement.get(element) ?? 0;
    const reload = (): void => {
      hls.once(HlsEvents.BUFFER_FLUSHED, () => {
        seekInPlace(element);
      });
      hls.trigger(HlsEvents.BUFFER_FLUSHING, {
        startOffset: 0,
        endOffset: Number.POSITIVE_INFINITY,
        type: "audio",
      });
    };
    const own: AudioShift = {
      earlierMs: () => this.earlierMs,
      setEarlierMs: (ms) => {
        if (ms === this.earlierMs) {
          return false;
        }
        this.earlierMs = ms;
        reload();
        return true;
      },
    };
    const onBuffered = (_event: string, data: FragBufferedData): void => {
      const shifted = shiftOfFragment.get(data.frag);
      if (shifted !== undefined && shifted !== this.earlierMs) {
        shiftOfFragment.delete(data.frag);
        reload();
      }
    };
    hls.on(HlsEvents.FRAG_BUFFERED, onBuffered);
    shiftByElement.set(element, own);
    return () => {
      hls.off(HlsEvents.FRAG_BUFFERED, onBuffered);
      if (shiftByElement.get(element) === own) {
        shiftByElement.delete(element);
      }
    };
  }
}
