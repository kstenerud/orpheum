// SPDX-License-Identifier: MPL-2.0

import {
  afterFirstPiece,
  joinsSmallChunks,
  measuresTheLink,
  paceAboveQuality,
  reportsLinkFromSamples,
  SmallChunkRun,
} from "./abr-choice.ts";
import {
  bufferAheadSeconds,
  type ChoiceWhy,
  type ChoosingHls,
  type ChoosingLink,
  type ChoosingOptions,
  type FollowedChunk,
} from "./abr-options.ts";
import { LinkEstimate, priorNoteText, type LinkSample } from "./link-estimate.ts";
import { ChunkOnItsWay, type AskingAgain } from "./abr-on-its-way.ts";
import type { NextChunkLink } from "./next-chunk.ts";
import { PlayedTime, StandingStill } from "./abr-video.ts";
import { Steadiness } from "./steadiness.ts";
import { StepUpShown } from "./step-up.ts";
import { QualityCeiling } from "./abr-ceiling.ts";
import { BusyPage, busyText } from "./abr-busy.ts";

/** How often the controller looks at a chunk on its way (D265 §3). */
export const lookAtChunkEveryMs = 500;

/** How often it looks at whether it may step up a quality (D247 §9). */
export const lookForStepUpEveryMs = 10_000;

export { startingPlayedMs, startingSamples } from "./abr-choice.ts";

export { holdsQualityAheadSeconds } from "./step-up.ts";

export type { ChoosingHls, ChoosingLink, ChoosingOptions, FollowedChunk } from "./abr-options.ts";

/**
 * Every choice of a chunked playback's quality (D265), by abr-choice.ts's rules: where it starts,
 * when a chunk on its way is given up, what the next chunk is of, the step-up, what voice leaves the
 * film, and which chunks measure the link; each by its own estimate of the link, trusted as far as
 * the evidence goes (D352): its first seconds latch nothing, it climbs as far as consistent samples
 * carry, and it grows steadier when it swings or its link flakes. hls.js asks it through OrpheumAbr
 * (abr-controller.ts).
 */
export class Choosing<Chunk extends FollowedChunk> {
  readonly #hls: ChoosingHls;
  readonly #options: ChoosingOptions;
  /** The chunk of picture on its way, followed to judge whether to give it up. */
  readonly #onItsWay = new ChunkOnItsWay<Chunk>();
  readonly isAwaitingTheCore = (): boolean => this.#onItsWay.isAwaitingTheCore();
  /** Asks again after a load hls.js stopped, counted with the chunks stuck (loadOnAfterFailures). */
  readonly askingAgain = (): AskingAgain => {
    this.#still.linkLost("its loading stopped");
    return this.#onItsWay.askingAgain();
  };
  /** The pace each paced chunk was asked to arrive at, bits a second. */
  readonly #paces = new WeakMap<Chunk, number>();
  /** Small chunks loaded back to back, which measure the link together (D414 §3). */
  readonly #smallChunks = new SmallChunkRun();
  /**
   * The link as its last chunks measured it, which every choice reads (D352 §2): hls.js's estimate,
   * weighted by each chunk's seconds, held one slow first sample of 1008 kb/s for minutes on a
   * 12 Mb/s path (the owner, on staging, 2026-10-26).
   */
  readonly #estimate: LinkEstimate;
  /** How steady the link has been, which sets the step-up's hold and headroom (D352 §3–§4). */
  readonly #steadiness: Steadiness;
  /** How long the video has played. */
  readonly #played = new PlayedTime();
  /** Where the video, asked to play, has stood still, and what came meanwhile. */
  readonly #still: StandingStill;
  /** The page's long tasks, which excuse a chunk from measuring the link or being given up (D382 §3). */
  readonly #busy: BusyPage;
  /** The ceiling and choice state this playback's quality is decided from (abr-ceiling.ts). */
  readonly #ceiling: QualityCeiling<Chunk>;
  readonly #timers: ReturnType<typeof setInterval>[];

  constructor(hls: ChoosingHls, options: ChoosingOptions, link: ChoosingLink<Chunk>) {
    this.#hls = hls;
    this.#options = options;
    this.#still = new StandingStill(options.linkLost);
    this.#estimate = new LinkEstimate(options.rememberedLink);
    this.#busy = new BusyPage(options.longTasks);
    const prior = this.#estimate.prior();
    if (prior !== undefined) {
      options.noteLink?.(priorNoteText(prior));
    }
    this.#steadiness = new Steadiness(options.monotonicMs(), options.startSteadiness);
    const stepUpShown = new StepUpShown((note) => options.noteLink?.(note));
    options.noteSteadiness?.(this.#steadiness.level());
    this.#ceiling = new QualityCeiling({
      hls,
      options,
      link,
      estimate: this.#estimate,
      steadiness: this.#steadiness,
      stepUpShown,
      onItsWay: this.#onItsWay,
      still: this.#still,
      busy: this.#busy,
    });
    this.#timers = [
      setInterval(() => {
        this.#ceiling.lookAtChunk();
        this.#ceiling.lookAtPlaying();
        this.#ceiling.lookForJump();
        this.#played.look(this.#hls.media, this.#options.monotonicMs());
        this.#ceiling.endStartingWhenDone(this.#played.playedMs());
      }, lookAtChunkEveryMs),
      setInterval(() => {
        this.#ceiling.lookForStepUp();
      }, lookForStepUpEveryMs),
    ];
  }

  /** The quality the first chunk is of. */
  firstLevel(): number {
    return this.#ceiling.firstLevel();
  }

  /**
   * Why level was last chosen, and the link's samples then, for the switch to it (ChoiceWhy);
   * undefined for a level never chosen.
   */
  whyChose(level: number): ChoiceWhy | undefined {
    return this.#ceiling.whyChose(level);
  }

  /** The quality the next chunk is of: a forced one, else the steady choice, under voice's ceiling. */
  nextLevel(): number {
    return this.#ceiling.nextLevel();
  }

  /**
   * Its group jumped: unless it keeps the film's own picture, it loads the common quality for
   * commonStartForMs, then settles higher or lower as it would (D286 §3).
   */
  groupJumped(): void {
    this.#ceiling.groupJumped();
  }

  /** The quality hls.js forced, or -1. */
  forcedLevel(): number {
    return this.#ceiling.forcedLevel();
  }

  /**
   * hls.js setting the next quality: its echo of what was just chosen, which changes nothing, or a
   * force, a switch down after a load error, obeyed until a chunk of it loads (D265 §8).
   */
  setLevel(level: number): void {
    this.#ceiling.setLevel(level);
  }

  /** A chunk of picture began loading, at the pace asked while voice is live. */
  loading(chunk: Chunk): void {
    this.#onItsWay.loading(chunk, this.#options.monotonicMs());
    const paceKbps = this.paceKbps();
    if (paceKbps !== undefined) {
      this.#paces.set(chunk, paceKbps * 1000);
    }
  }

  /**
   * The core answered a chunk of picture on its way with 425, being made: it is judged from when it
   * is made, not from when it was first asked for. Judged from then, a film's first play after the
   * core's start gave its own picture up for the lowest quality within two seconds, nothing having
   * arrived yet, and measured the link at a byte in two seconds, so it stayed there (the owner's film
   * on the production NAS, the owner's Firefox, 2026-10-20). A lower quality is made from the film too, and
   * slower than the copy of its own picture, so giving one up for it never brings a chunk sooner.
   */
  beingMade(chunk: Chunk): void {
    // Its 425's own body is counted loaded, its first byte with it: 81 bytes in two seconds gave
    // the twin up for 360p and measured the link at 667 kb/s (the owner's Firefox, 2026-10-20).
    this.#onItsWay.beingMade(chunk, this.#options.monotonicMs());
  }

  /** A chunk of picture's load failed or timed out, the core's 425 aside (ChunkOnItsWay.failed). */
  failed(chunk: Chunk, details: string): void {
    this.#still.linkLost(`a chunk failed (${details})`);
    this.#options.noteLink?.(
      this.#onItsWay.failed(
        chunk,
        details,
        `carried ${this.#options.carrierOf?.(chunk.url) ?? "unknown"}`,
      ),
    );
  }

  /** A chunk of picture loaded. */
  loaded(chunk: Chunk): void {
    this.#still.chunkLoaded();
    this.#onItsWay.loaded(chunk);
    this.#ceiling.forcedLoaded(chunk.level);
  }

  /**
   * The browser took a chunk of picture of level and held nothing of it (hls.js's
   * bufferAppendNoProgress): counted while the video stands still at that quality (D266).
   */
  notHeld(level: number): void {
    if (level === this.#hls.loadLevel) {
      this.#still.chunkNotHeld();
    }
  }

  /**
   * Whether a loaded chunk of picture measures the link alone, to be counted in the estimate and in
   * hls.js's (D265 §7). One too small to, loaded back to back with others of its quality, measures
   * it with them, in the estimate alone (SmallChunkRun, D414 §3).
   */
  measures(chunk: Chunk): boolean {
    const { loading, loaded } = chunk.stats;
    // Its bytes after its first piece, over the time after it (D382 §2).
    const measured = afterFirstPiece(
      { bytes: loaded, fromMs: loading.first, toMs: loading.end },
      this.#options.firstPieceOf?.(chunk.url),
    );
    const firstByteMs = Math.max(0, loading.first - loading.start);
    const loadedChunk = {
      loadMs: loading.end - loading.start,
      arrivingMs: measured.ms,
      bytes: measured.bytes,
      paceBitsPerSecond: this.#paces.get(chunk),
      isFromCache: this.#options.fromCache(chunk.url),
    };
    const isAlone = measuresTheLink(loadedChunk);
    if ((!isAlone && !joinsSmallChunks(loadedChunk)) || this.#isExcusedBusy(chunk)) {
      this.#smallChunks.clear();
      return false;
    }
    if (isAlone) {
      this.#smallChunks.clear();
      this.#sample({
        level: chunk.level,
        bytes: measured.bytes,
        firstByteMs,
        arrivedMs: measured.ms,
      });
      return true;
    }
    const small = {
      level: chunk.level,
      askedMs: loading.start,
      measuredFromMs: loading.end - measured.ms,
      endMs: loading.end,
      bytes: loaded,
      measuredBytes: measured.bytes,
    };
    const together = this.#smallChunks.add(small, firstByteMs);
    if (together !== undefined) {
      this.#sample(together);
    }
    return false;
  }

  /** Counts a sample of the link in the estimate, and ends the start once enough have played. */
  #sample(sample: LinkSample): void {
    this.#ceiling.sample(sample);
    this.#ceiling.endStartingWhenDone(this.#played.playedMs());
  }

  /**
   * Whether a loaded chunk's arrival, its first byte to its last, overlapped a long task of the page,
   * which excuses it from measuring the link (D382 §3), noted with the longest task's length.
   */
  #isExcusedBusy(chunk: Chunk): boolean {
    const { loading, loaded } = chunk.stats;
    const longestMs = this.#busy.longestWithin(loading.first, loading.end);
    if (longestMs === undefined) {
      return false;
    }
    const came = `${String(loaded)} B in ${String(Math.round(loading.end - loading.first))} ms`;
    this.#options.noteLink?.(busyText({ level: chunk.level, how: `loaded (${came})` }, longestMs));
    return true;
  }

  /**
   * The video stalled (D247 §2, watchStalls): a drop, which may make the playback steadier (D352
   * §4), and, while starting, the one thing besides a chunk given up that lowers the ceiling, to
   * what the link's estimate now chooses (§1).
   */
  stalled(): void {
    this.#ceiling.stalled();
  }

  /** The quality playing changed: the step-up holds from now, and a step up shown is noted (StepUpShown). */
  switched(): void {
    this.#ceiling.switched();
  }

  /**
   * The pace a download asks while this tab's voice is live, in kbit/s: paceAboveQuality times the
   * quality it loads, so the film never fills the link's queue in bursts ahead of the voice (D262
   * §2); undefined while voice is not live, or before a quality is loaded.
   */
  paceKbps(): number | undefined {
    const bitrate = this.#hls.levels[this.#hls.loadLevel]?.bitrate ?? 0;
    return this.#options.isVoiceLive() && bitrate > 0
      ? Math.ceil((bitrate * paceAboveQuality) / 1000)
      : undefined;
  }

  /**
   * The link as reported, and remembered for the device's next start (D257 §1): its estimate, the
   * centre the next start's prior is (bandwidth-sampling P2), never a bound of it, which would
   * remember each playback lower than the last; once reportsLinkFromSamples chunks measured it.
   * estimate, in kbit/s (D352 §1); undefined before reportsLinkFromSamples chunks measured it.
   */
  linkKbps(): number | undefined {
    const estimateBitsPerSecond = this.#estimate.estimateBitsPerSecond();
    return estimateBitsPerSecond === undefined || this.#estimate.count() < reportsLinkFromSamples
      ? undefined
      : estimateBitsPerSecond / 1000;
  }

  /**
   * The link its next chunk's load is reckoned over, for the start gate (next-chunk.ts): the
   * estimate's next-chunk bound at what is loaded ahead, from the remembered link alone before any
   * sample, and the wait its first byte is expected to take; undefined with neither (P5).
   */
  nextChunkLink(): NextChunkLink | undefined {
    const bitsPerSecond = this.#estimate.nextChunkBitsPerSecond(bufferAheadSeconds(this.#hls));
    return bitsPerSecond === undefined
      ? undefined
      : {
          kbps: bitsPerSecond / 1000,
          firstByteMs: this.#estimate.firstByteMs(),
          from: this.#estimate.kept() > 0 ? "confident" : "remembered",
        };
  }

  /** The playback's steadiness level (D352 §3). */
  steadiness(): number {
    return this.#steadiness.level();
  }

  /** Whether the playback is still starting (D352 §1). */
  isStarting(): boolean {
    return this.#ceiling.isStarting();
  }

  /** The highest quality it may ever load: the top, below any unplayable here (D266); no ceiling of the moment. */
  topLevel(): number {
    return this.#ceiling.topLevel();
  }

  stop(): void {
    for (const timer of this.#timers) {
      clearInterval(timer);
    }
    this.#busy.stop();
  }

  /**
   * Whether the quality loading can be given up as unplayable here, a lower one there to load
   * (D266), at a hole hls.js could not step over or at a decoding error a rebuild did not mend
   * (decode-recovery.ts): it is not the lowest. iPhone Safari kept 0.26 s of a well-formed first
   * chunk of a series' own picture, 242 frames over 10 s, and hls.js, stepping over the hole and
   * finding the playhead still, gave the playback up (the owner's group test, 2026-10-13); a TCL TV's
   * browser said it played HEVC and failed to decode the film's own HEVC picture at every rebuild
   * (the owner's test, staging, 2026-11-06).
   */
  canGiveUpLoading(): boolean {
    return this.#ceiling.canGiveUpLoading();
  }

  /** Gives the quality loading up as unplayable here, loading again from positionSeconds below it (canGiveUpLoading). */
  giveUpLoading(positionSeconds: number): void {
    this.#ceiling.giveUpLoading(positionSeconds);
  }

  /** A chunk of level the browser refused to append: it and every quality above are chosen no more. */
  appendRefused(level: number): void {
    this.#ceiling.appendRefused(level);
  }

  /**
   * The server's ceiling, kbps, with a chunk's answer: the highest rate it lets this player load,
   * its quality's average with its sound's, so its upload carries every player (D286 §5); undefined
   * lifts it. The next chunk is of a quality under it, and the step-up stays under it.
   */
  obeyServer(kbps: number | undefined): void {
    this.#ceiling.obeyServer(kbps);
  }
}
