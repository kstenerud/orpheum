// SPDX-License-Identifier: MPL-2.0

import { type LadderOffer, MovingDown } from "@orpheum/sdk/moving-down";
import { sayInterestOf, sendInterest } from "@orpheum/sdk/playback-interest";
import {
  askUntilAnswered,
  isPlaybackGone,
  reopenAtMostEveryMs,
  type ReopenAt,
} from "@orpheum/sdk/playback-reopen";
import { sendReport } from "@orpheum/sdk/playback-report";
import { leavePlayback, type LeftFor, type PlaybackDecision } from "@orpheum/sdk/playback-request";
import type { PlayerSoundRangeMode, SoundChoice } from "@orpheum/sdk/playback-sound";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { playChunked, type ChunkedPlayback } from "./chunked.ts";
import type { PlaybackFailure } from "./failure.ts";
import { LoadFailedAsks } from "./load-failed-asks.ts";
import { whenCopyGivenUp, type CopyGivenUpCause } from "./persons-pause.ts";
import { watchPersonsPause } from "./watch-persons-pause.ts";
import { positionMs } from "./play-video-events.ts";
import { startPlayReports, type PlayReports } from "./play-reports.ts";
import {
  askOnce,
  firstDecision,
  headersOf,
  type Asking,
  type OwnAskCause,
  type OwnAskExtras,
  type PlaybackAsk,
} from "./playback-ask.ts";
import type {
  AskedFrom,
  Attachment,
  PlaybackSessionOptions,
  PlaybackState,
  SessionAsk,
  ViewsPlayback,
  ViewsPlayer,
} from "./playback-session-parts.ts";
import { ReportRefused } from "./report.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * One played file's session, from the ask to the leave (playback-assembled-once.md §2, phase 3a):
 * it asks the core how the file plays here, attaches the player at where the view says it starts,
 * reports its play (startPlayReports) and says its interest (D309) by the playback's token, acts on
 * the core's answers as its rules say, asks again where its sound is chosen anew or its playback was
 * lost, and lets go of it at its end. It tells the view state, never words: each view says the
 * state in its own. It opens no socket and calls no play() or pause() (§2, D636 §2 and §3).
 */

/**
 * A decided playback: where it starts, and its reports' numbering, from 1 on across each video
 * attached to it (§1.2 item 10).
 */
interface Decided {
  readonly decision: PlaybackDecision;
  readonly startPositionMs: number;
  readonly numbering: () => number;
}

/** A decided playback attached to a video: its player where the session's, reports and interest. */
interface Attached {
  readonly decided: Decided;
  readonly video: VideoElement;
  readonly playback: ChunkedPlayback | undefined;
  readonly reports: PlayReports;
  readonly movingDown: MovingDown | undefined;
  /** Whether the person paused it, as a lost one is opened again (watchPersonsPause). */
  readonly isPaused: () => boolean;
  /** Stops its interest, and its watches of the video. */
  readonly stopSaying: () => void;
}

/** What an attach plays by: the player its reports read, the session's own where it is, its start. */
interface AttachedBy {
  readonly player: ViewsPlayer;
  readonly playback: ChunkedPlayback | undefined;
  readonly startPositionMs: number;
}

/** Where a video stands, as a lost playback is asked for again from it. */
interface StandsAt {
  readonly positionMs: number;
  readonly isPaused: boolean;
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
  readonly startBitRateKbps: number;
  readonly isStartHeldByNodeSpeed: boolean;
  readonly startPositionSeconds: number;
} {
  return {
    startBitRateKbps: decision.onLadder?.startBitRateKbps ?? 0,
    isStartHeldByNodeSpeed: decision.onLadder?.isStartHeldByNodeSpeed === true,
    startPositionSeconds: startPositionMs / 1000,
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

/** asked, its again told where the video it replaces stands now, where standsAt reads it. */
function answeredAs(asked: SessionAsk, standsAt: (() => StandsAt) | undefined): SessionAsk {
  if (standsAt === undefined || asked.again === undefined) {
    return asked;
  }
  return { ...asked, again: { ...asked.again, ...standsAt() } };
}

/** A count from 1. */
function countFromOne(): () => number {
  let count = 0;
  return () => {
    count += 1;
    return count;
  };
}

/** An attachment of nothing: a video attached to a playback no longer the session's. */
const noAttachment: Attachment = { release: () => Promise.resolve(), reportNow: () => undefined };

/** One played file's session (playback-assembled-once.md §2). */
export class PlaybackSession {
  private current: PlaybackState = { phase: "asking" };
  private readonly listeners = new Set<(state: PlaybackState) => void>();
  /** The playback decided now; undefined while it is asked for, and after the session's end. */
  private decided: Decided | undefined;
  /** The lower quality the view's player of the playback now moved to, once (movedDown). */
  private movedDownNow: LadderOffer | undefined;
  /** The videos attached to its playbacks: the one now's, and those their views still hold. */
  private readonly attachments = new Set<Attached>();
  /** The video the session plays each playback in with its own player, where its view gave one. */
  private ownVideo: HTMLVideoElement | undefined;
  /** The video last attached, where a sound chosen asks again from. */
  private lastVideo: VideoElement | undefined;
  /** Counts the asks: a decision for an ask overtaken, or for an ended session, is let go of. */
  private asks = 0;
  private endedFor: LeftFor | undefined;
  private lastReopenMs: number | undefined;
  private asking: Asking;
  private readonly firstStart: Promise<number | undefined>;
  private readonly loadFailedAsks: LoadFailedAsks;

  constructor(private readonly options: PlaybackSessionOptions) {
    this.asking = { api: options.api, ask: options.ask, formats: options.formats };
    this.loadFailedAsks = new LoadFailedAsks(options.nowMs, (at) => {
      this.reopenAt(at, "mediaBack");
    });
    const first: SessionAsk = { isReopen: false };
    this.firstStart = this.askThenAttach(
      () => options.asks?.(first) ?? firstDecision(this.asking, options.warmUps, options.nowMs),
      first,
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
   * Attaches video to the session's playbacks as its view mounts it: where views is undefined, the
   * session plays each playback decided in it with its own player (a cast's receiver); else the view
   * plays the one views names in its own, and the session reports it, says its interest and watches
   * it on the video, while it is the session's (the web's pages). Its release takes them off again.
   */
  attach(video: HTMLVideoElement, views?: ViewsPlayback): Attachment {
    if (this.endedFor !== undefined) {
      return noAttachment;
    }
    this.lastVideo = video;
    if (views === undefined) {
      return this.attachOwn(video);
    }
    const { decided } = this;
    if (decided?.decision.mediaToken !== views.mediaToken) {
      return noAttachment;
    }
    const startPositionMs = views.startPositionMs ?? decided.startPositionMs;
    const { player } = views;
    const attached = this.attachOn(decided, video, {
      player,
      playback: undefined,
      startPositionMs,
    });
    return this.attachmentOf(() => [attached]);
  }

  /** Plays each playback in video with the session's own player, the one decided now at once. */
  private attachOwn(video: HTMLVideoElement): Attachment {
    this.ownVideo = video;
    const { decided } = this;
    if (decided !== undefined && this.attachedNow() === undefined) {
      this.playOwn(decided, video);
    }
    return this.attachmentOf(() => [...this.attachments].filter((each) => each.video === video));
  }

  /** The attachment of what attachedOf reads as it is released, or reported now. */
  private attachmentOf(attachedOf: () => readonly Attached[]): Attachment {
    return {
      release: async () => {
        const released = attachedOf().filter((attached) => this.attachments.has(attached));
        for (const attached of released) {
          this.detachOne(attached, this.leftAtEnd("left"));
        }
        await Promise.all(released.map(({ reports }) => reports.reporter.settled()));
      },
      reportNow: () => {
        for (const { reports } of attachedOf()) {
          reports.reporter.flush(reports.lastPositionMs());
        }
      },
    };
  }

  /**
   * Carries out a sound choice that needs a playback of its own (D598 §3): a dynamic range asks for
   * the film again, an own playback saying why (soundRangeModeChosen) and the core reading the range its
   * person keeps for the device, a group's asking at the range. A range the playback already plays at
   * asks nothing. A group's dialogue boost is asked with each ask after, and turned on over a film
   * off its ladder, which has no boosted mix to switch to, asks again; on its ladder it switches in
   * place, the view's. Track and levelling choices switch in place, the view's (phase 4).
   */
  chooseSound(choice: SoundChoice): void {
    if (this.endedFor !== undefined) {
      return;
    }
    if (choice.kind === "soundRangeMode") {
      this.chooseRange(choice.mode);
    } else if (choice.kind === "boost") {
      this.chooseBoost(choice.isOn);
    }
  }

  /** Where the video last attached stands, in milliseconds; undefined where none was. */
  private positionNowMs(): number | undefined {
    return this.lastVideo === undefined ? undefined : positionMs(this.lastVideo);
  }

  private chooseRange(range: PlayerSoundRangeMode): void {
    const { ask } = this.asking;
    if (ask.kind === "group") {
      this.asking = { ...this.asking, ask: { ...ask, soundRangeMode: range } };
    }
    if (this.decided?.decision.preferences.soundRangeMode !== range) {
      this.askAgainFor({ cause: "soundRangeModeChosen", positionMs: this.positionNowMs() });
    }
  }

  private chooseBoost(isOn: boolean): void {
    const { ask } = this.asking;
    if (ask.kind !== "group") {
      return;
    }
    this.asking = { ...this.asking, ask: { ...ask, isDialogueBoostOn: isOn } };
    const { decided } = this;
    const isOffItsLadder =
      decided !== undefined &&
      decided.decision.onLadder === undefined &&
      this.movedDownNow === undefined;
    if (isOn && isOffItsLadder) {
      this.askAgainFor({ cause: "soundRangeModeChosen", positionMs: this.positionNowMs() });
    }
  }

  /**
   * Asks for the film again, why and from where again says (a sound chosen, or a view's own cause:
   * a subtitle fetched, another track, the original), the playback it replaces let go of (replace);
   * it starts where the view says (startPositionMs).
   */
  askAgainFor(again: AskedFrom): void {
    if (this.endedFor !== undefined) {
      return;
    }
    const asked: SessionAsk = { again, isReopen: false };
    this.replace("replaced");
    void this.askThenAttach(() => this.options.asks?.(asked) ?? askOnce(this.asking, again), asked);
  }

  /**
   * Opens the playback again where at says, for cause: its player gave the film's own picture or
   * sound up (CopyGivenUpCause), or its film can be read again after it could not (mediaBack), the
   * playback it replaces let go of (replace). The view's film stays shown meanwhile (reopening).
   */
  reopenAt(at: ReopenAt, cause: CopyGivenUpCause | "mediaBack"): void {
    if (this.endedFor !== undefined) {
      return;
    }
    this.replace("replaced");
    this.reopen({
      cause,
      positionMs: at.positionMs,
      isPaused: at.isPaused,
      durationMs: at.durationMs,
    });
  }

  /**
   * Its film can be read again, the video at at: after it could not (mediaBack), opened again at
   * once; after a load of it failed for good while the core said it could be read (loadFailed), by
   * the backstop's bound and waits (LoadFailedAsks).
   */
  mediaBack(at: ReopenAt, why: "mediaBack" | "loadFailed"): void {
    if (why === "loadFailed") {
      this.loadFailedAsks.failed(at);
    } else {
      this.reopenAt(at, "mediaBack");
    }
  }

  /**
   * Asks again for a playback taken off where again says, or, where standsAt is given, where its
   * video stands as the core answers, the view's film shown meanwhile: by the view's asks where
   * given, else waited out until the core answers (askUntilAnswered).
   */
  private reopen(again: AskedFrom, standsAt?: () => StandsAt): void {
    this.become({
      phase: "reopening",
      positionMs: again.positionMs ?? standsAt?.().positionMs ?? 0,
    });
    const asked: SessionAsk = { again, isReopen: true };
    const { waitMs } = this.options;
    void this.askThenAttach(
      () =>
        this.options.asks?.(asked) ?? askUntilAnswered(() => askOnce(this.asking, again), waitMs),
      asked,
      standsAt,
    );
  }

  /** Asks now for the next episode's playback, which a later session of it takes (NextWarmUp). */
  warmNext(next: { readonly fileId: number; readonly itemId?: number | undefined }): void {
    const { warmUps } = this.options;
    const { fileId, itemId } = next;
    warmUps?.warm(fileId, itemId, () =>
      askOnce({
        ...this.asking,
        ask: { kind: "own", fileId, itemId, cause: "upNext", extras: extrasOf(this.asking.ask) },
      }),
    );
  }

  /** Sends a report now, of where the video attached to the playback now last held media. */
  reportNow(): void {
    void this.reportedNow();
  }

  /**
   * Sends a report now, as reportNow does, and answers once the core has answered it, taken or not:
   * where the video stood is at the core then (D675 §9's receiver ends its cast after it).
   */
  async reportedNow(): Promise<void> {
    const reports = this.attachedNow()?.reports;
    if (reports === undefined) {
      return;
    }
    reports.reporter.flush(reports.lastPositionMs());
    await reports.reporter.settled();
  }

  /**
   * Sends a report now and waits for its answer, as reportedNow does, then holds every report of
   * the session until the release it answers (PlayReporter.hold): what they are sent by is about to
   * end, as a Watch Together guest's membership at their Leave, and the last, as the session ends
   * after it, would be refused.
   */
  async reportedThenHeld(): Promise<() => void> {
    await this.reportedNow();
    const releases = [...this.attachments].map((each) => each.reports.reporter.hold());
    return () => {
      for (const release of releases) {
        release();
      }
    };
  }

  /**
   * Where the video attached to the playback now last held media, in ms, as its reports say it;
   * undefined where none reports (D675 §9's receiver tells its cast's remote so as it ends the cast).
   */
  lastPositionMs(): number | undefined {
    return this.attachedNow()?.reports.lastPositionMs();
  }

  /** Ends the session: its playbacks let go of for leftFor, and a decision still asked for too. */
  end(leftFor: LeftFor): void {
    if (this.endedFor !== undefined) {
      return;
    }
    this.endedFor = leftFor;
    this.decided = undefined;
    this.loadFailedAsks.stop();
    this.detachAll(this.leftAtEnd(leftFor));
    this.become({ phase: "ended" });
  }

  private become(state: PlaybackState): void {
    this.current = state;
    for (const listener of [...this.listeners]) {
      listener(state);
    }
  }

  /** The video attached to the playback now, where one is. */
  private attachedNow(): Attached | undefined {
    const { decided } = this;
    return [...this.attachments].find((each) => each.decided === decided);
  }

  /** leftFor where the rules let a playback go at its end (shouldLetGoAtEnd), else nothing. */
  private leftAtEnd(leftFor: LeftFor): LeftFor | undefined {
    return this.options.rules.shouldLetGoAtEnd ? leftFor : undefined;
  }

  /**
   * The playback now is replaced, an ask still out overtaken: taken off its videos and let go of for
   * leftFor, unless its views hold it until they go (shouldReportUntilItsVideoGoes).
   */
  private replace(leftFor: LeftFor): void {
    this.decided = undefined;
    this.asks += 1; // an ask still out is overtaken
    if (!this.options.rules.shouldReportUntilItsVideoGoes) {
      this.detachAll(this.leftAtEnd(leftFor));
    }
  }

  /**
   * Asks by ask, then plays its decision where startPositionMs says, told where the video it replaces
   * stands by then where standsAt reads it; where it started, if it did.
   */
  private async askThenAttach(
    ask: () => Promise<PlaybackDecision>,
    asked: SessionAsk,
    standsAt?: () => StandsAt,
  ): Promise<number | undefined> {
    this.asks += 1;
    const askedAs = this.asks;
    if (!asked.isReopen) {
      this.become({ phase: "asking" });
    }
    try {
      const askedMonoMs = performance.now();
      const decision = await ask();
      this.options.decided?.(decision, { askedMs: askedMonoMs, decidedMs: performance.now() });
      if (askedAs !== this.asks || this.endedFor !== undefined) {
        this.overtaken(decision);
        return undefined;
      }
      return this.play(
        decision,
        this.options.startPositionMs(decision, answeredAs(asked, standsAt)),
      );
    } catch (cause) {
      if (askedAs === this.asks && this.endedFor === undefined) {
        this.become({ phase: "notStarted", cause });
      }
      return undefined;
    }
  }

  /**
   * A decision overtaken by another ask, or come after the session ended: let go of where the session
   * asked for it; the view's asking keeps what it asked for (asks).
   */
  private overtaken(decision: PlaybackDecision): void {
    if (this.options.asks === undefined) {
      leavePlayback(this.options.api, decision.mediaToken, this.endedFor ?? "replaced");
    }
  }

  /**
   * Plays decision from startPositionMs: in the session's own player where it has a video of its
   * own, else in the view's, whose video attaches to it.
   */
  private play(decision: PlaybackDecision, startPositionMs: number): number {
    const numbering = countFromOne();
    const decided: Decided = { decision, startPositionMs, numbering };
    this.decided = decided;
    this.movedDownNow = undefined;
    if (this.ownVideo === undefined) {
      this.becomePlaying(decided);
    } else {
      this.playOwn(decided, this.ownVideo);
    }
    return startPositionMs;
  }

  /** Starts the session's own player on decided in video, with its reports, interest and watches. */
  private playOwn(decided: Decided, video: HTMLVideoElement): void {
    const { decision, startPositionMs } = decided;
    let hasFailed = false;
    const playback = this.startPlayer(video, decided, (failure, whatFailed) => {
      hasFailed = true;
      this.become({ phase: "failed", decision, failure, whatFailed });
    });
    const player = { readLinkKbps: () => playback.estimateKbps(), hasFailed: () => hasFailed };
    this.attachOn(decided, video, { player, playback, startPositionMs });
    this.becomePlaying(decided);
  }

  /** The session is playing decided. */
  private becomePlaying(decided: Decided): void {
    const { decision, startPositionMs } = decided;
    const movedDown = this.movedDownNow;
    this.become({
      phase: "playing",
      decision,
      delivery: deliveryOf(decision),
      playback: this.attachedNow()?.playback,
      startPositionMs,
      ...(movedDown === undefined ? {} : { movedDown }),
    });
  }

  /**
   * Attaches decided to video: its reports, interest and watches; and, in a view's player of a film
   * off its ladder, its move to the lower quality a stall starts (D253).
   */
  private attachOn(decided: Decided, video: HTMLVideoElement, by: AttachedBy): Attached {
    const movingDown =
      by.playback === undefined && decided.decision.onLadder === undefined
        ? new MovingDown({
            readLinkKbps: by.player.readLinkKbps,
            askAgain: () => {
              reports.reporter.flush(positionMs(video));
            },
            onMove: (offer) => {
              this.movedDown(decided, offer);
            },
          })
        : undefined;
    const reports = this.reportsOf(decided, video, {
      ...by,
      movingDown,
      refused: (cause) => {
        this.refused(attached, cause);
      },
    });
    const stopInterest = this.sayInterest(video, decided.decision.mediaToken);
    const pause = watchPersonsPause(video);
    const stopCopy = this.watchCopyGivenUp(video);
    const stopSaying = (): void => {
      stopInterest();
      pause.stop();
      stopCopy();
    };
    const { playback } = by;
    const { isPaused } = pause;
    const attached: Attached = {
      decided,
      video,
      playback,
      reports,
      movingDown,
      isPaused,
      stopSaying,
    };
    this.attachments.add(attached);
    return attached;
  }

  /** Starts the session's own player on decided in video, telling onFailed its failure. */
  private startPlayer(
    video: HTMLVideoElement,
    decided: Decided,
    onFailed: (failure: PlaybackFailure, whatFailed: string | undefined) => void,
  ): ChunkedPlayback {
    const { decision, startPositionMs } = decided;
    const startsFilm = this.options.startsFilm ?? playChunked;
    const starting = this.options.starting?.(decision, startPositionMs) ?? {};
    const played = decision.onLadder?.url ?? decision.url;
    return startsFilm(video, new URL(played, globalThis.location.origin).href, {
      onFailed,
      ...startOf(decision, startPositionMs),
      monotonicMs: () => performance.now(),
      ...mediaOptionsOf(this.options.media),
      ...starting,
    });
  }

  /** The view's player of decided moves to offer, its lower quality (D253): once, while it is now's. */
  private movedDown(decided: Decided, offer: LadderOffer): void {
    if (decided !== this.decided || this.movedDownNow !== undefined) {
      return;
    }
    this.movedDownNow = offer;
    this.becomePlaying(decided);
  }

  /** Opens the playback again where its copy was given up, where the rules say (whenCopyGivenUp). */
  private watchCopyGivenUp(video: VideoElement): () => void {
    if (!this.options.rules.shouldReopenWhenCopyGivenUp) {
      return () => undefined;
    }
    return whenCopyGivenUp(video, (at, cause) => {
      this.reopenAt(at, cause);
    });
  }

  /** Says what the player wants of the chunks, where the rules say it (D309). */
  private sayInterest(video: VideoElement, mediaToken: string): () => void {
    if (!this.options.rules.shouldSendInterest) {
      return () => undefined;
    }
    const headers = headersOf(this.asking.ask);
    return sayInterestOf(
      video,
      (said) => {
        sendInterest(
          this.options.api,
          { mediaToken, ...(headers === undefined ? {} : { headers }) },
          said,
        );
      },
      this.options.isNoPersonsPause,
    );
  }

  /**
   * The play reports of decided's playback on video, numbered on across its videos (Decided), each
   * sent by the SDK's sender and its answer acted on: a refusal for good told refused.
   */
  private reportsOf(
    decided: Decided,
    video: VideoElement,
    by: AttachedBy & {
      readonly movingDown: MovingDown | undefined;
      readonly refused: (cause: unknown) => void;
    },
  ): PlayReports {
    const { api, reportContexts, rules } = this.options;
    const { mediaToken } = decided.decision;
    const headers = headersOf(this.asking.ask);
    const { startPositionMs, movingDown } = by;
    return startPlayReports(
      video,
      {
        mediaToken,
        resumePositionMs: rules.shouldSeekToTheStart ? startPositionMs : 0,
        startPositionMs,
        readLinkKbps: by.player.readLinkKbps,
        hasFailed: by.player.hasFailed,
        movingDown,
        contexts: reportContexts,
        numbering: decided.numbering,
      },
      async (report, sent) => {
        try {
          const answer = await sendReport(
            api,
            { mediaToken, ...sent, ...(headers === undefined ? {} : { headers }) },
            report,
          );
          movingDown?.answered(answer.lowerQuality);
        } catch (cause) {
          if (cause instanceof ReportRefused) {
            by.refused(cause.cause);
          }
          throw cause;
        }
      },
    );
  }

  /**
   * The core refused reports of attached's playback for good, while it is the playback now: where it
   * lost it and the rules ask again (§4 B5), it is asked for again where its video stands, by the
   * reopen's waits, unless one was reopened less than reopenAtMostEveryMs ago, which is told, so a
   * core losing each one it opens is no loop.
   */
  private refused(attached: Attached, cause: unknown): void {
    if (attached.decided !== this.decided || !this.attachments.has(attached)) {
      return;
    }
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
    // Paused or playing as the person left it (the owner's test, 2026-10-18: "Press play to carry
    // on" could not be done, the video still playing).
    const standsAt = (): StandsAt => ({
      positionMs: attached.reports.lastPositionMs(),
      isPaused: attached.isPaused(),
    });
    if (this.options.rules.shouldReportUntilItsVideoGoes) {
      // Its view holds it on, and where its video has got to is read as the core answers.
      this.replace("replaced");
      this.reopen({ cause: gone }, standsAt);
      return;
    }
    const at = standsAt();
    // Lost, so not let go of: the core has nothing to let go.
    this.decided = undefined;
    this.detachAll(undefined);
    this.reopen({ cause: gone, ...at });
  }

  /** Takes every playback off its video, an ask still out overtaken, letting go for leftFor. */
  private detachAll(leftFor: LeftFor | undefined): void {
    this.asks += 1; // an ask still out is overtaken
    for (const attached of [...this.attachments]) {
      this.detachOne(attached, leftFor);
    }
  }

  /** Takes attached off its video: let go of for leftFor first where given, then its last report. */
  private detachOne(attached: Attached, leftFor: LeftFor | undefined): void {
    this.attachments.delete(attached);
    if (leftFor !== undefined) {
      leavePlayback(this.options.api, attached.decided.decision.mediaToken, leftFor);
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

/** What an own ask's device adds to each ask, which the next episode's is asked with too. */
function extrasOf(ask: PlaybackAsk): OwnAskExtras | undefined {
  return ask.kind === "own" ? ask.extras : undefined;
}
