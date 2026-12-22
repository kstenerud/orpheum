// SPDX-License-Identifier: MPL-2.0

/**
 * The room a chunked playback's picture buffer has for the next chunk (D464): each chunk sized at
 * each quality by its own bytes, the chunks the buffer holds, and the buffer's limit, the device's
 * table's or one worked out from what the device has shown of its buffer, kept in the browser's
 * storage for its user agent (D651, picture-evidence.ts). From them, the quality the next chunk
 * fits at beside the chunk before it (pairLevel), the first step-down after it (foreseenStep), and
 * how far ahead to load so it fits beside what is held (roomAheadSeconds).
 */

import type { ForeseenStepDown } from "@orpheum/sdk/step-down-foresight";
import { ownPictureLevel, type ChoiceLevel } from "./abr-choice.ts";
import type { ChoiceWhy } from "./abr-options.ts";
import {
  isTested,
  joinedEvidence,
  megabytes,
  mostHeldWrittenEveryBytes,
  refusedLimitOf,
  testedShareAboveLimit,
  type EvidenceMemory,
  type PictureEvidence,
} from "./picture-evidence.ts";
import { pictureStreamOf } from "./step-foresight.ts";

/**
 * The share of the picture buffer the chunks held and the next may take together: the rest is the
 * browser's own room. 23 MB chunks beside small ones played in Silk's 31.5 MB on a 1 GB Fire TV
 * (VQ294's run, 2026-11-11). A justified constant, the owner's (D464 §3).
 */
const roomShareOfBufferLimit = 0.9;

/**
 * A made quality's encoder buffer, in seconds of its average rate: the node encodes at -maxrate 1.5×
 * and -bufsize 2× the quality's rate (internal/node/encode/encoder.go), so a chunk of it holds at
 * most its peak rate over its length and this much more (D464 §3). A justified constant.
 */
const madeBufferSeconds = 2;

/**
 * hls.js's own look-up tolerance (maxFragLookUpTolerance): a chunk ending no further than it past
 * the start of the picture loaded is no longer held before the next.
 */
const lookUpToleranceSeconds = 0.25;

/**
 * A chunk of picture as the room keeps it: its place on the grid, the quality it was loaded at, its
 * span, its bytes as loaded.
 */
export interface HeldChunk {
  readonly sn: number;
  readonly level: number;
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly bytes: number;
}

/** A chunk as a quality's playlist lists it: its EXT-X-BITRATE, bits a second, where it says one. */
export interface GridChunk {
  readonly sn: number | "initSegment";
  readonly start: number;
  readonly duration: number;
  readonly bitrate: number | null;
}

/** A quality as the room reads it: its rates and, once loaded, its playlist's chunks. */
export interface RoomLevel extends ChoiceLevel {
  readonly details?: { readonly fragments: readonly GridChunk[] } | undefined;
}

/** The span of picture loaded around where it plays (hls.js's mainForwardBufferInfo). */
export interface HeldSpan {
  readonly start: number;
  readonly end: number;
}

/** What the room reads of hls.js. */
export interface RoomHls {
  readonly levels: readonly RoomLevel[];
  readonly minAutoLevel: number;
  /** With, from hls.js, the seconds loaded ahead of where it plays (len). */
  readonly mainForwardBufferInfo: (HeldSpan & { readonly len?: number }) | null;
}

/** A playback's picture buffer limit, and what it rests on where below the table's. */
export interface PictureLimit {
  readonly bytes: number;
  /** What it rests on, for a note, where below the table's: "from 2 refusals". */
  readonly said: string | undefined;
  /** Whether it tests a limit grown old (D651 §5). */
  readonly isTest: boolean;
}

/**
 * The picture buffer's room: its limit, and the chunks it holds. The limit is worked out from what
 * the device has shown of its buffer, never kept (D651): the device's table's (assumedBytes); below
 * it, where refusals of two playbacks agree and none is contradicted by what the device has held,
 * the second-tightest of their bounds, or a step above it where they have grown old, as a test;
 * below that, for the rest of the playback, the tightest bound refused in it, never below the most
 * held. Each refusal and the most held at once are kept for the device's next playback.
 */
export class PictureRoom {
  readonly #assumedBytes: number;
  readonly #memory: EvidenceMemory;
  readonly #note: (note: string) => void;
  /** When the room was made, the playback's id among the device's (Refusal's playbackId). */
  readonly #startedMs: number;
  #evidence: PictureEvidence;
  /** The most held at once as last written. */
  #writtenMostHeldBytes: number;
  /** What was held over the span last read. */
  #heldBytes = 0;
  /** The tightest bound refused in this playback, contradicted or not. */
  #refusedBytes: number | undefined;
  readonly #held = new Map<number, HeldChunk>();

  constructor(options: {
    readonly assumedBytes: number;
    readonly memory: EvidenceMemory;
    readonly note: (note: string) => void;
  }) {
    this.#assumedBytes = options.assumedBytes;
    this.#memory = options.memory;
    this.#note = options.note;
    this.#startedMs = options.memory.nowMs();
    this.#evidence = options.memory.read();
    this.#writtenMostHeldBytes = this.#evidence.mostHeldBytes;
    const limit = this.limit();
    if (limit.isTest) {
      this.#note(
        `picture buffer ${String(limit.said)}, its newest refusal a week old or more: tried at ${megabytes(limit.bytes)}`,
      );
    }
  }

  /** The buffer's limit, and what it rests on. */
  limit(): PictureLimit {
    const kept = this.#keptLimit();
    if (this.#refusedBytes === undefined) {
      return kept;
    }
    const bytes = Math.max(this.#refusedBytes, this.#evidence.mostHeldBytes);
    return bytes < kept.bytes ? { bytes, said: "refused in this playback", isTest: false } : kept;
  }

  /** The buffer's limit, in bytes. */
  limitBytes(): number {
    return this.limit().bytes;
  }

  /** What the chunks held and the next may take together, in bytes. */
  roomBytes(): number {
    return this.limitBytes() * roomShareOfBufferLimit;
  }

  /** The limit the device's kept refusals set, or the table's (D651 §3, §5). */
  #keptLimit(): PictureLimit {
    const refused = refusedLimitOf(this.#evidence, this.#assumedBytes);
    if (refused === undefined) {
      return { bytes: this.#assumedBytes, said: undefined, isTest: false };
    }
    const said = `from ${String(refused.refusals)} refusals`;
    const testBytes = Math.min(this.#assumedBytes, refused.bytes * testedShareAboveLimit);
    return isTested(this.#evidence, testBytes, this.#startedMs)
      ? { bytes: testBytes, said: `testing ${megabytes(refused.bytes)} ${said}`, isTest: true }
      : { bytes: refused.bytes, said, isTest: false };
  }

  /**
   * A chunk of picture was buffered, span now loaded around where it plays: it is held, a chunk
   * that ended before the span is no longer, and the most held at once is counted.
   */
  buffered(chunk: HeldChunk, span: HeldSpan | null): void {
    this.#held.set(chunk.sn, chunk);
    if (span === null) {
      return;
    }
    const heldBytes = this.#heldIn(span);
    if (heldBytes > this.#evidence.mostHeldBytes) {
      this.#heldMost(heldBytes);
    }
  }

  /** The bytes held in span, the chunks that ended before it let go. */
  #heldIn(span: HeldSpan): number {
    let heldBytes = 0;
    for (const [sn, each] of this.#held) {
      if (each.endSeconds <= span.start) {
        this.#held.delete(sn);
      } else if (each.startSeconds < span.end) {
        heldBytes += each.bytes;
      }
    }
    this.#heldBytes = heldBytes;
    return heldBytes;
  }

  /**
   * The device held bytes at once, more than ever before: a refusal kept at or under them is
   * contradicted, and dropped, said; the most held is written where it contradicts one or has risen
   * by mostHeldWrittenEveryBytes since last written.
   */
  #heldMost(bytes: number): void {
    const { refusals } = this.#evidence;
    const contradicted = refusals.filter((each) => each.boundBytes <= bytes).length;
    this.#evidence = {
      mostHeldBytes: bytes,
      refusals: refusals.filter((each) => each.boundBytes > bytes),
    };
    if (contradicted > 0) {
      this.#note(
        `picture buffer held ${megabytes(bytes)} at once, more than ${String(contradicted)} refusals kept said it could: not its size, and dropped`,
      );
    }
    if (contradicted > 0 || bytes - this.#writtenMostHeldBytes >= mostHeldWrittenEveryBytes) {
      this.#writtenMostHeldBytes = bytes;
      this.#memory.write(this.#evidence);
    }
  }

  /**
   * The browser refused a chunk of picture of chunkBytes for its memory, span loaded where it
   * plays (D651): the buffer is smaller than what it held and the chunk. Tighter than any before in
   * this playback, the bound holds for the rest of it, never below the most held; and it is kept for
   * the device's next playbacks unless the most held contradicts it or it is no less than the
   * table's, which is said instead.
   */
  refused(chunkBytes: number, span: HeldSpan | null): void {
    const heldBytes = span === null ? this.#heldBytes : this.#heldIn(span);
    const boundBytes = heldBytes + chunkBytes;
    if (this.#refusedBytes !== undefined && boundBytes >= this.#refusedBytes) {
      return;
    }
    const beforeBytes = this.limitBytes();
    this.#refusedBytes = boundBytes;
    const said = `picture buffer refused with ${megabytes(heldBytes)} held and a chunk of ${megabytes(chunkBytes)}`;
    const { mostHeldBytes } = this.#evidence;
    if (boundBytes <= mostHeldBytes) {
      this.#note(`${said}: the device has held ${megabytes(mostHeldBytes)}, so not its size`);
      return;
    }
    if (boundBytes >= this.#assumedBytes) {
      this.#note(
        `${said}: no less than the table's ${megabytes(this.#assumedBytes)}, so not its size`,
      );
      return;
    }
    const refusal = { boundBytes, refusedAtMs: this.#memory.nowMs(), playbackId: this.#startedMs };
    this.#evidence = joinedEvidence(this.#evidence, { mostHeldBytes, refusals: [refusal] });
    this.#memory.write(this.#evidence);
    this.#note(
      `${said}: kept; limit ${megabytes(beforeBytes)}, ${megabytes(this.limitBytes())} for this playback`,
    );
  }

  /** Whether chunk sn is held, at any quality, and not yet played past what is loaded in span. */
  holds(sn: number, span: HeldSpan): boolean {
    const chunk = this.#held.get(sn);
    return chunk !== undefined && chunk.endSeconds > span.start + lookUpToleranceSeconds;
  }

  /** The chunks held just before chunk sn, still in span, nearest first. */
  heldBefore(sn: number, span: HeldSpan): readonly HeldChunk[] {
    const before: HeldChunk[] = [];
    for (let at = sn - 1; ; at -= 1) {
      const chunk = this.#held.get(at);
      if (chunk === undefined || chunk.endSeconds <= span.start + lookUpToleranceSeconds) {
        return before;
      }
      before.push(chunk);
    }
  }
}

/** A picture room as a forward buffer reads it: its limit, and how far ahead it lets a level load. */
export interface BufferRoom {
  readonly limitBytes: () => number;
  /** What the limit rests on, where below the table's (PictureLimit's said). */
  readonly limitSaid: () => string | undefined;
  /** How far ahead the next chunk, at level, fits beside what is held; undefined for no bound. */
  readonly aheadSeconds: (level: number) => number | undefined;
}

/**
 * room as the forward buffer of hls reads it, the next chunk paced at the quality its controller
 * chose (chosenLevel) before any step-down, else the level the buffer says: a chunk plays at the
 * quality chosen where waiting lets it fit (D464 §4).
 */
export function bufferRoomOf(
  hls: RoomHls,
  room: PictureRoom,
  chosenLevel: () => number | undefined,
): BufferRoom {
  return {
    limitBytes: () => room.limitBytes(),
    limitSaid: () => room.limit().said,
    aheadSeconds: (level) => roomAheadSeconds(hls, room, chosenLevel() ?? level),
  };
}

/**
 * The chunk hls.js loads next, at any quality: the chunk the picture loaded ends in, but where the
 * room holds it, at whatever quality, the one after it. hls.js 1.7.3 takes the next chunk on the
 * quality it last loaded, and loadsNoChunkAgain makes it do so on every other (D503 §4): a chunk
 * whose picture ends short of its playlist's end, a made quality's chunk 40 ending at 200.77 s and
 * its playlist at 200.784, was loaded again at the quality above, 22.8 MB, where the room had
 * judged chunk 41 (file 1504 on the Fire TV, 2026-11-15; idiosyncrasies.md).
 */
export function nextChunkOf(
  hls: RoomHls,
  room: PictureRoom,
): (GridChunk & { readonly sn: number }) | undefined {
  const span = hls.mainForwardBufferInfo;
  const fragments = gridOf(hls);
  if (span === null || fragments === undefined) {
    return undefined;
  }
  const endsIn = fragments.find((chunk) => chunk.start + chunk.duration > span.end);
  const isHeld = typeof endsIn?.sn === "number" && room.holds(endsIn.sn, span);
  return numbered(isHeld ? fragments.find((chunk) => chunk.sn === Number(endsIn.sn) + 1) : endsIn);
}

/** The film's chunks, the same at every quality, from the first quality whose playlist is loaded. */
function gridOf(hls: RoomHls): readonly GridChunk[] | undefined {
  return hls.levels.find((each) => each.details !== undefined)?.details?.fragments;
}

/** A chunk of picture with its number on the grid; undefined for none, or an init segment. */
function numbered(chunk: GridChunk | undefined): (GridChunk & { readonly sn: number }) | undefined {
  return chunk === undefined || chunk.sn === "initSegment" ? undefined : { ...chunk, sn: chunk.sn };
}

/**
 * The bytes of a chunk at level, by the quality's own: its playlist's EXT-X-BITRATE for the chunk
 * where it says one (the film's own picture, D464 §1); else the film's own picture's average rate;
 * else a made quality's bound, its peak rate over the chunk and its encoder's buffer (madeBufferSeconds),
 * since H.264 at the film's height may be no smaller than the film's HEVC.
 */
export function chunkBytesAt(
  levels: readonly RoomLevel[],
  level: number,
  chunk: Pick<GridChunk, "sn" | "duration">,
): number {
  const quality = levels[level];
  if (quality === undefined) {
    return 0;
  }
  const said = quality.details?.fragments.find((each) => each.sn === chunk.sn)?.bitrate ?? 0;
  if (said > 0) {
    return (said * chunk.duration) / 8;
  }
  if (level === ownPictureLevel(levels)) {
    return (quality.averageBitrate * chunk.duration) / 8;
  }
  return (quality.bitrate * chunk.duration + quality.averageBitrate * madeBufferSeconds) / 8;
}

/** The quality pairLevel chose for the next chunk, and that chunk with its bytes then. */
export interface PairChoice {
  readonly level: number;
  readonly chunk?: {
    /** The chunk hls.js loads next (nextChunkOf). */
    readonly sn: number;
    /** Its bytes at the quality chosen, and at the one it loads at. */
    readonly chosenBytes: number;
    readonly bytes: number;
    /** The bytes of the chunk held before it. */
    readonly beforeBytes: number;
  };
}

/**
 * The quality the next chunk is loaded at (D464 §3): chosen, where it fits in the room beside the
 * chunk held before it; else the highest below at which it fits; else the lowest. The chunk judged
 * is the one hls.js loads next, the same at every quality (nextChunkOf).
 */
export function pairLevel(hls: RoomHls, room: PictureRoom, chosen: number): PairChoice {
  const span = hls.mainForwardBufferInfo;
  const next = nextChunkOf(hls, room);
  if (span === null || next === undefined) {
    return { level: chosen };
  }
  const beforeBytes = room.heldBefore(next.sn, span)[0]?.bytes ?? 0;
  const chosenBytes = chunkBytesAt(hls.levels, chosen, next);
  const roomBytes = room.roomBytes();
  let level = chosen;
  let bytes = chosenBytes;
  while (level > hls.minAutoLevel && beforeBytes + bytes > roomBytes) {
    level -= 1;
    bytes = chunkBytesAt(hls.levels, level, next);
  }
  return { level, chunk: { sn: next.sn, chosenBytes, bytes, beforeBytes } };
}

/**
 * The bytes of the chunk hls.js loads next at the quality pairLevel gives it where its controller
 * chose chosen, by the room's own count: a refusal's chunk where hls.js names none. 0 where it is
 * not known.
 */
export function nextChunkBytes(
  hls: RoomHls,
  room: PictureRoom,
  chosen: number | undefined,
): number {
  return chosen === undefined ? 0 : (pairLevel(hls, room, chosen).chunk?.bytes ?? 0);
}

/**
 * The fewest chunks after the next that foreseenStep looks over, where the buffer holds fewer: a
 * quality's run, started as it says, takes FFmpeg's open of 5 to 8 s and its first chunk to make
 * (file 15497, production, 2026-11-17), about one chunk of film at 2x, so two give it one to spare.
 * A justified constant.
 */
const foreseenChunksAtLeast = 2;

/** A step-down foreseen: the quality a chunk after the next will step down to, and that chunk. */
export interface ForeseenStep {
  readonly level: number;
  readonly sn: number;
  readonly startSeconds: number;
}

/**
 * The first chunk after the next that will step down from chosen, and the quality it will (D532 §1),
 * judged as pairLevel judges the next beside the chunk before it, each at chosen until the first
 * that steps, the next at the quality pair loads it at; over as many chunks as the buffer holds
 * before the next, and at least foreseenChunksAtLeast. Undefined for none, or one to the quality
 * the next loads at, which the player asks for already.
 */
export function foreseenStep(
  hls: RoomHls,
  room: PictureRoom,
  { chosen, pair }: { readonly chosen: number; readonly pair: PairChoice },
): ForeseenStep | undefined {
  const span = hls.mainForwardBufferInfo;
  const fragments = gridOf(hls);
  const next = pair.chunk;
  if (span === null || fragments === undefined || next === undefined) {
    return undefined;
  }
  const roomBytes = room.roomBytes();
  const lastSn = next.sn + Math.max(foreseenChunksAtLeast, room.heldBefore(next.sn, span).length);
  let beforeBytes = next.bytes;
  for (let sn = next.sn + 1; sn <= lastSn; sn += 1) {
    const chunk = numbered(fragments.find((each) => each.sn === sn));
    if (chunk === undefined) {
      return undefined;
    }
    let level = chosen;
    let bytes = chunkBytesAt(hls.levels, level, chunk);
    while (level > hls.minAutoLevel && beforeBytes + bytes > roomBytes) {
      level -= 1;
      bytes = chunkBytesAt(hls.levels, level, chunk);
    }
    if (level < chosen) {
      return level === pair.level ? undefined : { level, sn, startSeconds: chunk.start };
    }
    beforeBytes = bytes;
  }
  return undefined;
}

/** step, as the server is told it: by its quality's stream; undefined where its playlist names none. */
function saidStepOf(hls: RoomHls, step: ForeseenStep): ForeseenStepDown | undefined {
  const pictureStream = pictureStreamOf(hls.levels[step.level]?.uri);
  return pictureStream === undefined
    ? undefined
    : { pictureStream, fromMs: Math.round(step.startSeconds * 1000) };
}

/** Whether two step-downs told are the same, none being the same as none. */
function isSameStep(a: ForeseenStepDown | undefined, b: ForeseenStepDown | undefined): boolean {
  return a?.pictureStream === b?.pictureStream && a?.fromMs === b?.fromMs;
}

/**
 * A playback's step-down of the one chunk that does not fit (D464 §3), between hls.js and the
 * quality its controller chose: level gives hls.js the quality pairLevel says, keeping the one
 * chosen for the room's pacing (chosen); hls.js sets the quality it loads back on its controller at
 * every tick, and that echo (isEcho) is no quality forced (D266). Each step-down is noted once for
 * its chunk and quality, and kept as why its quality was chosen, for the switch to it (whyChose).
 * The first step-down after the next chunk (foreseenStep) is told to foresee, by its quality's
 * stream, each time it changes, and undefined once there is none (D532 §1).
 */
export class StepDown {
  readonly #hls: RoomHls;
  readonly #room: PictureRoom;
  readonly #note: ((step: string) => void) | undefined;
  #chosen: number | undefined;
  #steppedTo: number | undefined;
  /** The step last noted, by its chunk and the quality it stepped down to. */
  #noted: { readonly sn: number; readonly level: number } | undefined;
  /** The chunk last stepped down, and the quality it was stepped down to. */
  #stepped: { readonly sn: number; readonly level: number } | undefined;
  /** The chunk last noted kept at its step-down (keptDown). */
  #keptNoted: number | undefined;
  readonly #why = new Map<number, ChoiceWhy>();
  readonly #foresee: ((step: ForeseenStepDown | undefined) => void) | undefined;
  /** The step-down last told to foresee; undefined for none. */
  #foreseen: ForeseenStepDown | undefined;

  constructor(
    hls: RoomHls,
    room: PictureRoom,
    tell: {
      readonly note?: ((step: string) => void) | undefined;
      readonly foresee?: ((step: ForeseenStepDown | undefined) => void) | undefined;
    } = {},
  ) {
    this.#hls = hls;
    this.#room = room;
    this.#note = tell.note;
    this.#foresee = tell.foresee;
  }

  /** The quality the next chunk loads at, where its controller chose chosen. */
  level(chosen: number): number {
    this.#chosen = chosen;
    const pair = pairLevel(this.#hls, this.#room, chosen);
    this.#tellForeseen(foreseenStep(this.#hls, this.#room, { chosen, pair }));
    const kept = this.#keptDown(pair);
    if (kept !== undefined) {
      this.#steppedTo = kept;
      return kept;
    }
    if (pair.level === chosen || pair.chunk === undefined) {
      this.#steppedTo = undefined;
      this.#why.delete(chosen);
      return chosen;
    }
    this.#steppedTo = pair.level;
    this.#stepped = { sn: pair.chunk.sn, level: pair.level };
    if (this.#noted?.sn !== pair.chunk.sn || this.#noted.level !== pair.level) {
      this.#noted = { sn: pair.chunk.sn, level: pair.level };
      const why =
        `chunk ${String(pair.chunk.sn)} steps down from level ${String(chosen)}:` +
        ` ${megabytes(pair.chunk.chosenBytes)} beside ${megabytes(pair.chunk.beforeBytes)} held` +
        ` is over the room's ${megabytes(this.#room.roomBytes())};` +
        ` level ${String(pair.level)}'s ${megabytes(pair.chunk.bytes)}`;
      this.#why.set(pair.level, { why, linkSamples: "" });
      this.#note?.(why);
    }
    return pair.level;
  }

  /**
   * The quality a chunk stepped down and asked for again, as after it failed or was not made yet,
   * keeps while less than its length is loaded ahead, where the pair would now go higher: the
   * quality it stepped down to (D503 §3). Its retry was judged afresh, and with the heavy chunk
   * before it played out, chunk 41, stepped down to level 3 and answered 425, was asked again at
   * level 5 with nothing ahead, 21.4 MB, and play stood 6.7 s (file 1504 on the Fire TV,
   * 2026-11-15). Undefined where it does not hold.
   */
  #keptDown(pair: PairChoice): number | undefined {
    const stepped = this.#stepped;
    if (stepped === undefined || pair.chunk?.sn !== stepped.sn || pair.level <= stepped.level) {
      return undefined;
    }
    const aheadSeconds = this.#littleAheadSeconds();
    if (aheadSeconds === undefined) {
      return undefined;
    }
    if (this.#keptNoted !== stepped.sn) {
      this.#keptNoted = stepped.sn;
      this.#note?.(
        `chunk ${String(stepped.sn)} asked again at level ${String(stepped.level)}, its step-down,` +
          ` with ${aheadSeconds.toFixed(1)} s ahead`,
      );
    }
    return stepped.level;
  }

  /** The seconds loaded ahead, where they are fewer than the next chunk's; undefined otherwise. */
  #littleAheadSeconds(): number | undefined {
    const aheadSeconds = this.#hls.mainForwardBufferInfo?.len;
    const next = nextChunkOf(this.#hls, this.#room);
    return aheadSeconds !== undefined && next !== undefined && aheadSeconds < next.duration
      ? aheadSeconds
      : undefined;
  }

  /**
   * Tells foresee the step-down foreseen, by its quality's stream, where it is not the one told
   * last; one to a quality whose playlist names no stream is none.
   */
  #tellForeseen(step: ForeseenStep | undefined): void {
    const said = step === undefined ? undefined : saidStepOf(this.#hls, step);
    if (isSameStep(this.#foreseen, said)) {
      return;
    }
    this.#foreseen = said;
    this.#foresee?.(said);
  }

  /** The quality its controller last chose, before any step-down; undefined before it chose. */
  chosen(): number | undefined {
    return this.#chosen;
  }

  /** Whether hls.js setting level is its echo of the step-down just given it. */
  isEcho(level: number): boolean {
    return level === this.#steppedTo;
  }

  /** Why level was stepped down to, where it was the last time it was given. */
  whyChose(level: number): ChoiceWhy | undefined {
    return this.#why.get(level);
  }
}

/**
 * How far ahead the picture may be loaded so the next chunk, at level, fits in the room beside what
 * is held (D464 §4): to the end of the chunks held from the earliest whose bytes, with every held
 * chunk after it and the next, fit; hls.js loads the next chunk once playback reaches that chunk,
 * the browser freeing what is before it. Where even the chunk before the next does not fit beside
 * it, that one chunk's length; undefined where everything held fits beside it, or nothing is held.
 */
export function roomAheadSeconds(
  hls: RoomHls,
  room: PictureRoom,
  level: number,
): number | undefined {
  const next = nextChunkOf(hls, room);
  const span = hls.mainForwardBufferInfo;
  if (next === undefined || span === null) {
    return undefined;
  }
  const held = room.heldBefore(next.sn, span);
  const nearest = held[0];
  if (nearest === undefined) {
    return undefined;
  }
  const roomBytes = room.roomBytes();
  let bytes = chunkBytesAt(hls.levels, level, next);
  let earliest: HeldChunk | undefined;
  for (const chunk of held) {
    if (bytes + chunk.bytes > roomBytes) {
      break;
    }
    bytes += chunk.bytes;
    earliest = chunk;
  }
  if (earliest === held.at(-1)) {
    return undefined;
  }
  return nearest.endSeconds - (earliest ?? nearest).startSeconds;
}
