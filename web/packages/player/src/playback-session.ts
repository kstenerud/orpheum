// SPDX-License-Identifier: MPL-2.0

import {
  askUntilAnswered,
  isPlaybackGone,
  leavePlayback,
  reopenAtMostEveryMs,
  sayInterestOf,
  sendInterest,
  sendReport,
  type Api,
  type LeftFor,
  type NextWarmUp,
  type PlayableFormats,
  type PlaybackDecision,
  type PlayerSoundRange,
  type FetchRequest,
  type SoundChoice,
} from "@orpheum/sdk";

import { playChunked, type ChunkedPlayback } from "./chunked.ts";
import type { PlaybackFailure } from "./failure.ts";
import { MovingDown, type LadderOffer } from "./moving-down.ts";
import { positionMs } from "./play-video-events.ts";
import type { ReportContexts } from "./play-video-events.ts";
import { startPlayReports, type PlayReports } from "./play-reports.ts";
import {
  askOnce,
  firstDecision,
  headersOf,
  type Asking,
  type OwnAskCause,
  type PlaybackAsk,
} from "./playback-ask.ts";
import { ReportRefused } from "./report.ts";

/**
 * One played file's session, from the ask to the leave (playback-assembled-once.md §2, phase 3a):
 * it asks the core how the file plays here, attaches the player at where the view says it starts,
 * reports its play (startPlayReports) and says its interest (D309) by the playback's token, acts on
 * the core's answers as its rules say, asks again where its sound is chosen anew or its playback was
 * lost, and lets go of it at its end. It tells the view state, never words: each view says the
 * state in its own. It opens no socket and calls no play() or pause() (§2, D636 §2 and §3): the
 * admin's stop is a state the view pauses on.
 */

/** What the session does with the core's answers and at its end; §4 of the plan settles each. */
export interface PlaybackRules {
  /** Whether a playback the core lost is asked for again where it was (§4 B5). */
  readonly shouldReopenWhenGone: boolean;
  /** Whether the admin's stop ends its reports and is told to the view to pause on (§4 B1). */
  readonly shouldObeyStop: boolean;
  /** Whether what its player wants of the chunks is said (D309; §4 B6). */
  readonly shouldSendInterest: boolean;
  /** Whether its playback is let go of at its end (D258 §2, D309 §7). */
  readonly shouldLetGoAtEnd: boolean;
}

/** What a session needs: the connection given, the video, what it asks, and its view's parts. */
export interface PlaybackSessionOptions {
  readonly api: Api; // the connection is given, never opened (D636 §2's seam)
  readonly video: HTMLVideoElement;
  readonly ask: PlaybackAsk;
  readonly formats: PlayableFormats;
  /** How the player reads the chunks: the path to the core, and the authorization of an own ask. */
  readonly media: { readonly authorization?: string; readonly fetch?: FetchRequest | undefined };
  /** Extra report fields only the view has. */
  readonly reportContexts?: ReportContexts | undefined;
  readonly rules: PlaybackRules;
  readonly nowMs: () => number;
  /** Where in the film the decided playback starts, in milliseconds: the view's to say. */
  readonly startAtMs: (decision: PlaybackDecision) => number;
  /**
   * Called as each decided playback is about to start: what the player starts with that only the
   * view knows (its sound's rendition), where it has any.
   */
  readonly starting?:
    ((decision: PlaybackDecision, startPositionMs: number) => StartingOptions) | undefined;
  /** The view's next-episode warm-ups, outliving each session (warmNext, firstDecision). */
  readonly warmUps?: NextWarmUp<PlaybackDecision> | undefined;
  /** Starts a film on the video: the player's playChunked, a test's stand-in where given. */
  readonly startsFilm?: typeof playChunked | undefined;
  /** The waits of a lost playback's asking again (askUntilAnswered): the real clock's where absent. */
  readonly waitMs?: ((ms: number) => Promise<void>) | undefined;
  /**
   * The player the view attaches itself to each decided playback, where it does (the web's guest
   * page until phase 3c moves the web's attach here): the session starts none, reads this one's link
   * and failure for its reports, and says where a stall's lower quality is ready (movedDown, D253).
   */
  readonly viewsPlayer?: ViewsPlayer | undefined;
  /** Told each decision as it comes, with when it was asked and answered (D631 §1). */
  readonly decided?: ((decision: PlaybackDecision, times: DecisionTimes) => void) | undefined;
}

/** A player a view attaches itself, which a session reads (PlaybackSessionOptions.viewsPlayer). */
export interface ViewsPlayer {
  /** The link's speed as the player measures it, undefined until it can say (D247 §1). */
  readonly readLinkKbps: () => number | undefined;
  /** Whether the player failed: a failed player reports no stall (D533 §3). */
  readonly hasFailed: () => boolean;
}

/** When a decision was asked for and answered, on the page's monotonic clock, in ms. */
export interface DecisionTimes {
  readonly askedMs: number;
  readonly decidedMs: number;
}

/** What a view adds to the player's start. */
export interface StartingOptions {
  readonly startAudioRenditionIndex?: number;
}

/** Where a session is: what the view shows and acts on. */
export type PlaybackState =
  | { readonly phase: "asking" }
  | {
      readonly phase: "playing";
      readonly decision: PlaybackDecision;
      readonly delivery: "direct" | "converted";
      /** Its player: the session's own, none where the view attaches its own (viewsPlayer). */
      readonly playback: ChunkedPlayback | undefined;
      /** Where it started, in milliseconds. */
      readonly startPositionMs: number;
      /**
       * The lower quality the view's player of a film off its ladder moves to, a stall having started
       * it and it being ready while the player still cannot keep up (D253); once, per playback.
       */
      readonly movedDown?: LadderOffer | undefined;
    }
  | { readonly phase: "reopening"; readonly positionMs: number }
  /** The admin's stop (D243 §9), with the admin's message. */
  | { readonly phase: "stopped"; readonly message: string }
  /** The core refused its reports for good, a lost playback not asked for again among them. */
  | { readonly phase: "refused"; readonly cause: unknown }
  /** The core could not be asked, or refused the ask. */
  | { readonly phase: "notStarted"; readonly cause: unknown }
  | {
      readonly phase: "failed";
      readonly decision: PlaybackDecision;
      readonly failure: PlaybackFailure;
      readonly whatFailed?: string | undefined;
    }
  | { readonly phase: "ended" };

/** A decided playback attached to the video: its player, reports and interest. */
interface Attached {
  readonly decision: PlaybackDecision;
  readonly playback: ChunkedPlayback | undefined;
  readonly startPositionMs: number;
  readonly reports: PlayReports;
  readonly movingDown: MovingDown | undefined;
  readonly stopSaying: () => void;
}

/** How the core gives the film: as it is only where it gave it so (playsOwnFile). */
export function deliveryOf(decision: PlaybackDecision): "direct" | "converted" {
  return decision.onLadder === undefined && decision.delivery === "direct" ? "direct" : "converted";
}

/**
 * Where decision's player starts: at startPositionMs, and on the core's ladder within the speed its
 * offer gives, with whether its node's speed held it there, so its player jumps once to its link's
 * quality (start-quality-by-node-speed.md §4); at the lowest, not held, off the ladder.
 */
function startOf(
  decision: PlaybackDecision,
  startPositionMs: number,
): {
  readonly startAtBps: number;
  readonly isStartHeldByNodeSpeed: boolean;
  readonly startPositionS: number;
} {
  return {
    startAtBps: decision.onLadder?.startAtBps ?? 0,
    isStartHeldByNodeSpeed: decision.onLadder?.isStartHeldByNodeSpeed === true,
    startPositionS: startPositionMs / 1000,
  };
}

/** The player's reading of the chunks: by the media's authorization and path, where given. */
function mediaOptionsOf(media: PlaybackSessionOptions["media"]): {
  readonly authorization?: string;
  readonly fetch?: FetchRequest;
} {
  return {
    ...(media.authorization === undefined ? {} : { authorization: media.authorization }),
    ...(media.fetch === undefined ? {} : { fetch: media.fetch }),
  };
}

/** One played file's session (playback-assembled-once.md §2). */
export class PlaybackSession {
  private current: PlaybackState = { phase: "asking" };
  private readonly listeners = new Set<(state: PlaybackState) => void>();
  private attached: Attached | undefined;
  /** Counts the asks: a decision for an ask overtaken, or for an ended session, is let go of. */
  private asks = 0;
  private endedFor: LeftFor | undefined;
  private lastReopenMs: number | undefined;
  /** Whether the view's player of the attached playback moved to its lower quality (movedDown). */
  private hasMovedDown = false;
  private asking: Asking;
  private readonly firstStart: Promise<number | undefined>;

  constructor(private readonly options: PlaybackSessionOptions) {
    this.asking = { api: options.api, ask: options.ask, formats: options.formats };
    this.firstStart = this.askThenAttach(
      () => firstDecision(this.asking, options.warmUps, options.nowMs),
      options.startAtMs,
    );
  }

  get state(): PlaybackState {
    return this.current;
  }

  /** Where the first playback started, in milliseconds; undefined where none did. */
  get started(): Promise<number | undefined> {
    return this.firstStart;
  }

  subscribe(listener: (state: PlaybackState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Carries out a sound choice that needs a playback of its own (D598 §3): a dynamic range asks for
   * the film again, an own playback saying why (soundRangeChosen) and the core reading the range its
   * person keeps for the device, a group's asking at the range. A range the playback already plays at
   * asks nothing. A group's dialogue boost is asked with each ask after, and turned on over a film
   * off its ladder, which has no boosted mix to switch to, asks again; on its ladder it switches in
   * place, the view's. Track and levelling choices switch in place, the view's (phase 4).
   */
  chooseSound(choice: SoundChoice): void {
    if (this.endedFor !== undefined) {
      return;
    }
    if (choice.kind === "soundRange") {
      this.chooseRange(choice.range);
    } else if (choice.kind === "boost") {
      this.chooseBoost(choice.isOn);
    }
  }

  private chooseRange(range: PlayerSoundRange): void {
    const { ask } = this.asking;
    if (ask.kind === "group") {
      this.asking = { ...this.asking, ask: { ...ask, soundRange: range } };
    }
    if (this.attached?.decision.preferences.soundRange !== range) {
      this.askAgain();
    }
  }

  private chooseBoost(isOn: boolean): void {
    const { ask } = this.asking;
    if (ask.kind !== "group") {
      return;
    }
    this.asking = { ...this.asking, ask: { ...ask, isDialogueBoostOn: isOn } };
    const { attached } = this;
    const isOffItsLadder =
      attached !== undefined && attached.decision.onLadder === undefined && !this.hasMovedDown;
    if (isOn && isOffItsLadder) {
      this.askAgain();
    }
  }

  /**
   * Asks for the film again for a sound chosen, letting go of the playback it replaces: an own one
   * where it plays, a group's where the view says, the core having started it where the group is.
   */
  private askAgain(): void {
    const atMs = positionMs(this.options.video);
    const startAtMs = this.asking.ask.kind === "group" ? this.options.startAtMs : () => atMs;
    this.detach("replaced");
    void this.askThenAttach(() => askOnce(this.asking, "soundRangeChosen"), startAtMs);
  }

  /** Asks now for the next episode's playback, which a later session of it takes (NextWarmUp). */
  warmNext(next: { readonly fileId: number; readonly itemId?: number | undefined }): void {
    const { warmUps } = this.options;
    const { fileId, itemId } = next;
    warmUps?.warm(fileId, itemId, () =>
      askOnce({ ...this.asking, ask: { kind: "own", fileId, itemId, cause: "upNext" } }),
    );
  }

  /** Sends a report now, of where the video last held media. */
  reportNow(): void {
    const reports = this.attached?.reports;
    reports?.reporter.flush(reports.lastPositionMs());
  }

  /** Ends the session: its playback let go of for leftFor, and a decision still asked for too. */
  end(leftFor: LeftFor): void {
    if (this.endedFor !== undefined) {
      return;
    }
    this.endedFor = leftFor;
    this.detach(leftFor);
    this.become({ phase: "ended" });
  }

  private become(state: PlaybackState): void {
    this.current = state;
    for (const listener of [...this.listeners]) {
      listener(state);
    }
  }

  /** Asks by ask, then attaches its decision at where startAtMs says; where it started, if it did. */
  private async askThenAttach(
    ask: () => Promise<PlaybackDecision>,
    startAtMs: (decision: PlaybackDecision) => number,
  ): Promise<number | undefined> {
    this.asks += 1;
    const asked = this.asks;
    this.become({ phase: "asking" });
    try {
      const askedMs = performance.now();
      const decision = await ask();
      this.options.decided?.(decision, { askedMs, decidedMs: performance.now() });
      if (asked !== this.asks || this.endedFor !== undefined) {
        // Overtaken by another ask, or the session ended while it asked: let go of.
        leavePlayback(this.options.api, decision.mediaToken, this.endedFor ?? "replaced");
        return undefined;
      }
      return this.attach(decision, startAtMs(decision));
    } catch (cause) {
      if (asked === this.asks && this.endedFor === undefined) {
        this.become({ phase: "notStarted", cause });
      }
      return undefined;
    }
  }

  /** Starts the player on decision at startPositionMs, and its reports and interest. */
  private attach(decision: PlaybackDecision, startPositionMs: number): number {
    const { viewsPlayer } = this.options;
    let failure: { failure: PlaybackFailure; whatFailed?: string | undefined } | undefined;
    const playback =
      viewsPlayer === undefined
        ? this.startPlayer(decision, startPositionMs, (failed, whatFailed) => {
            failure = { failure: failed, whatFailed };
            this.become({ phase: "failed", decision, failure: failed, whatFailed });
          })
        : undefined;
    const player = viewsPlayer ?? {
      readLinkKbps: () => playback?.estimateKbps(),
      hasFailed: () => failure !== undefined,
    };
    const movingDown =
      viewsPlayer !== undefined && decision.onLadder === undefined
        ? new MovingDown({
            readLinkKbps: player.readLinkKbps,
            askAgain: () => {
              reports.reporter.flush(positionMs(this.options.video));
            },
            onMove: (offer) => {
              this.movedDown(reports, offer);
            },
          })
        : undefined;
    const reports = this.reportsOf(decision, startPositionMs, { ...player, movingDown });
    const stopSaying = this.sayInterest(decision.mediaToken);
    this.attached = { decision, playback, startPositionMs, reports, movingDown, stopSaying };
    this.hasMovedDown = false;
    this.become({
      phase: "playing",
      decision,
      delivery: deliveryOf(decision),
      playback,
      startPositionMs,
    });
    return startPositionMs;
  }

  /** Starts the session's own player on decision at startPositionMs, telling onFailed its failure. */
  private startPlayer(
    decision: PlaybackDecision,
    startPositionMs: number,
    onFailed: (failure: PlaybackFailure, whatFailed: string | undefined) => void,
  ): ChunkedPlayback {
    const { video, media } = this.options;
    const startsFilm = this.options.startsFilm ?? playChunked;
    const starting = this.options.starting?.(decision, startPositionMs) ?? {};
    const played = decision.onLadder?.url ?? decision.url;
    return startsFilm(video, new URL(played, globalThis.location.origin).href, {
      onFailed,
      ...startOf(decision, startPositionMs),
      monotonicMs: () => performance.now(),
      ...mediaOptionsOf(media),
      ...starting,
    });
  }

  /** The view's player of the attached playback moves to offer, its lower quality (D253). */
  private movedDown(reports: PlayReports, offer: LadderOffer): void {
    const { attached } = this;
    if (attached?.reports !== reports) {
      return;
    }
    this.hasMovedDown = true;
    this.become({
      phase: "playing",
      decision: attached.decision,
      delivery: deliveryOf(attached.decision),
      playback: attached.playback,
      startPositionMs: attached.startPositionMs,
      movedDown: offer,
    });
  }

  /** Says what the player wants of the chunks, where the rules say it (D309). */
  private sayInterest(mediaToken: string): () => void {
    if (!this.options.rules.shouldSendInterest) {
      return () => undefined;
    }
    const headers = headersOf(this.asking.ask);
    return sayInterestOf(this.options.video, (said) => {
      sendInterest(
        this.options.api,
        { mediaToken, ...(headers === undefined ? {} : { headers }) },
        said,
      );
    });
  }

  /**
   * The play reports of decision's playback, numbered from 1 for each (§1.2 item 10), each sent by
   * the SDK's sender and its answer acted on (answered); none once the admin stopped it.
   */
  private reportsOf(
    decision: PlaybackDecision,
    startPositionMs: number,
    player: ViewsPlayer & { readonly movingDown: MovingDown | undefined },
  ): PlayReports {
    const { api, video, reportContexts } = this.options;
    const { mediaToken } = decision;
    const headers = headersOf(this.asking.ask);
    let reportSeq = 0;
    let isStopped = false;
    const reports: PlayReports = startPlayReports(
      video,
      {
        mediaToken,
        resumePositionMs: 0,
        startPositionMs,
        readLinkKbps: player.readLinkKbps,
        hasFailed: player.hasFailed,
        movingDown: player.movingDown,
        contexts: reportContexts,
        numbering: () => {
          reportSeq += 1;
          return reportSeq;
        },
      },
      async (report, sent) => {
        if (isStopped) {
          return;
        }
        try {
          const answer = await sendReport(
            api,
            { mediaToken, ...sent, ...(headers === undefined ? {} : { headers }) },
            report,
          );
          player.movingDown?.answered(answer.lowerQuality);
          if (answer.stop !== undefined && this.options.rules.shouldObeyStop) {
            isStopped = true;
            this.stopped(reports, answer.stop.message);
          }
        } catch (cause) {
          if (cause instanceof ReportRefused && this.attached?.reports === reports) {
            this.refused(reports, cause.cause);
          }
          throw cause;
        }
      },
    );
    return reports;
  }

  /** The admin stopped the playback (D243 §9): its reports end, and the view is told to pause. */
  private stopped(reports: PlayReports, message: string): void {
    if (this.attached?.reports === reports) {
      this.become({ phase: "stopped", message });
    }
  }

  /**
   * The core refused reports of the playback for good: where it lost it and the rules ask again
   * (§4 B5), it is asked for again where it was, by the reopen's waits, unless one was reopened less
   * than reopenAtMostEveryMs ago, which is told, so a core losing each one it opens is no loop.
   */
  private refused(reports: PlayReports, cause: unknown): void {
    const nowMs = this.options.nowMs();
    const canReopen =
      this.options.rules.shouldReopenWhenGone &&
      isPlaybackGone(cause) &&
      (this.lastReopenMs === undefined || nowMs - this.lastReopenMs >= reopenAtMostEveryMs);
    if (!canReopen) {
      this.become({ phase: "refused", cause });
      return;
    }
    this.lastReopenMs = nowMs;
    const atMs = reports.lastPositionMs();
    // Lost, so not let go of: the core has nothing to let go.
    this.detachAll(undefined);
    this.become({ phase: "reopening", positionMs: atMs });
    const { waitMs } = this.options;
    // A group's is started where the view says, the core having started it where the group is.
    void this.askThenAttach(
      () => askUntilAnswered(() => askOnce(this.asking, gone), waitMs),
      this.asking.ask.kind === "group" ? this.options.startAtMs : () => atMs,
    );
  }

  /** Takes the playback off the video, letting go of it for leftFor. */
  private detach(leftFor: LeftFor): void {
    this.detachAll(this.options.rules.shouldLetGoAtEnd ? leftFor : undefined);
  }

  /** Takes the playback off: let go of for leftFor first where given, then its last report sent. */
  private detachAll(leftFor: LeftFor | undefined): void {
    const { attached } = this;
    this.attached = undefined;
    this.asks += 1; // an ask still out is overtaken
    if (attached === undefined) {
      return;
    }
    if (leftFor !== undefined) {
      leavePlayback(this.options.api, attached.decision.mediaToken, leftFor);
    }
    attached.stopSaying();
    attached.movingDown?.stop();
    // While the video still holds the film: where it was is where it was left.
    attached.reports.stop();
    attached.playback?.destroy();
  }
}

/** The cause a lost playback is asked for again with. */
const gone: OwnAskCause = "playbackGone";

/** Opens a session on one played file: it starts asking at once. */
export function openPlaybackSession(options: PlaybackSessionOptions): PlaybackSession {
  return new PlaybackSession(options);
}
