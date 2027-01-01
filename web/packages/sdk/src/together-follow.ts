// SPDX-License-Identifier: MPL-2.0

import {
  expectedGroupPositionMs,
  type GroupCommand,
  type PlayerState,
  type TogetherConnection,
} from "./together-connection.ts";
import {
  isHostAwaitingLead,
  isAskedByItsGroup,
  isFollowerOf,
  LeaderAwaited,
  isCatchingUpOf,
  isLeaderOf,
  otherPlayersOf,
} from "./together-roster.ts";
import type { PlaybackReport } from "./together.ts";
import { GroupJumpsTold, movedItselfByOf, type ChunkLoaded } from "./together-player-events.ts";
import { GroupLeader, LeaderCatchUp, PlaybackTold, withPlaybackId } from "./together-leader.ts";
import { commandOfEvent, mayLead, sendAfterMs, type GroupNow } from "./together-lead.ts";
import { FollowedChanges, heldByOf, notePlayedWhileHeld } from "./together-followed.ts";
import { OwnMoves, personsMovesOf } from "./together-own-moves.ts";
import { DriftCorrector } from "./together-follow-correction.ts";
import { isInStep, positionMsOf, type FollowedMedia } from "./together-media.ts";
import { LoadSpeed } from "./together-load-speed.ts";
import { GroupLoading } from "./together-loading.ts";
import { Refill } from "./together-refill.ts";
import { pageAtMove, ShownAgain } from "./together-sound.ts";
import { startGateOf, type StartGate } from "./start-gate.ts";
import { bufferingCauseOf, bufferingNote, HoldingNotes } from "./together-buffering.ts";
import { followedTuning, RecentEvents, type FollowOptions } from "./together-follow-options.ts";
import { HAVE_FUTURE_DATA } from "./media-element.ts";
import type { SyncTuning } from "./together-tuning.ts";

export { browserPauseWindowMs, scrubPauseWindowMs } from "./together-lead.ts";
export {
  aimAheadAtMostMs,
  loadedCatchUpLeadMs,
  playerLoadsAheadMs,
  waitAheadAtMostMs,
} from "./together-load-speed.ts";
export { checkDriftEveryMs, type FollowOptions } from "./together-follow-options.ts";

/**
 * One player following its group, as followGroup describes it. Where it is in correcting its drift
 * is owned by its DriftCorrector (together-follow-correction.ts). The rest of its state is facts
 * that hold beside any phase: whether it has once been in step, is refilling, waits for the group's
 * answer to its command, and has a seek loading.
 */
export class GroupFollower {
  readonly #media: FollowedMedia;
  readonly #connection: TogetherConnection;
  readonly #options: FollowOptions;
  /**
   * The moves it makes itself, marked so their events are not taken for its person's, nor, on a
   * wireless receiver, the pauses and plays that answer them (D522 §2).
   */
  readonly #ownMoves: OwnMoves;
  /** When it moved for each change of its group, against when the change reached it. */
  readonly #followed: FollowedChanges;
  /** The group's jumps it told its player of. */
  readonly #jumps = new GroupJumpsTold();
  /** What it tells its player to load while its group waits or another is behind (D283 §2, D285 §2). */
  readonly #loading: GroupLoading;
  /** The player's last events, as "<event>[(own)]@<monotonic ms>", for a command's note. */
  readonly #recentEvents = new RecentEvents();
  /** Whether it has once been where the group is: until then it holds no one up (D246 §6). */
  #hasCaughtUp = false;
  /**
   * Whether its player sought itself to switch its sound and has not yet played on since: its
   * buffering until then is the switch's refill (PlayerState.isSwitchingSound, D906).
   */
  #isSwitchingSound = false;
  /** Whether it played the film with its group on this page: a position of its own (D377 §3, §4). */
  #hasPlayedAlong = false;
  /** Its wait, on each new connection, to hear of its group's leader (D377 §3). */
  readonly #leaderAwaited = new LeaderAwaited();
  /** Whether it has stalled or sought, why, and whether it has loaded enough ahead to play on. */
  readonly #refill = new Refill();
  /** Whether the group was last told it buffers, so loading only tells it of a change. */
  #wasReportedBuffering: boolean | undefined = undefined;
  /** When it notes what holds its group up. */
  readonly #holding = new HoldingNotes();
  /**
   * Whether a command this player sent awaits the server's answer: until the group is told again or
   * the command refused, the player is left as its person put it, not pulled back to the group as
   * it was. A pong or a roster is no answer: taken for one, a pong arriving just after a host's play
   * held the player paused again (the M4 closing audit, 2026-10-08).
   */
  #isAwaitingGroup = false;
  /** The connection's answers heard when this player last sent a command (answersHeard). */
  #answersHeardAtCommand = 0;
  /** How fast it loads, measured while it loads (D250 §4). */
  readonly #loadSpeed = new LoadSpeed();
  /** Corrects its drift from a playing group: nudged away, sought across, or held at its position. */
  readonly #corrector: DriftCorrector;
  /** A leading player's pause or seek not yet sent, which a seek that follows it at once replaces. */
  #pendingCommand: ReturnType<typeof setTimeout> | undefined = undefined;
  /** The command pendingCommand will send, while one waits. */
  #pendingKind: GroupCommand["command"] | undefined = undefined;
  /** What it carries out of its group's changes while it leads (D371 §1). */
  readonly #leader: GroupLeader;
  /** How it plays its film, for a cast's remote (D371 §4). */
  readonly #playback: PlaybackTold;
  /** The wait before it plays while it leads, as a player alone waits (start-gate.ts). */
  readonly #startGate: StartGate;
  /** Ends its start gate's standing aside, which it does while it follows, its follower moving it. */
  readonly #stopStandingAside: () => void;
  /** Ends its start gate's counting it asked to play while its group asks it (isAskedByItsGroup). */
  readonly #stopAsking: () => void;
  /** Whether its page was shown again and it has not played since, a follower. */
  readonly #shownAgain = new ShownAgain();
  /** Whether, leading, it catches up to its group after a stall the group played on through (D374). */
  readonly #leaderCatchUp = new LeaderCatchUp();

  constructor(media: FollowedMedia, connection: TogetherConnection, options: FollowOptions) {
    this.#media = media;
    this.#connection = connection;
    this.#options = options;
    this.#hasPlayedAlong = options.hasPlayedAlong === true;
    this.#ownMoves = new OwnMoves(() => this.#isOnReceiver());
    this.#loading = new GroupLoading(media, connection);
    this.#followed = new FollowedChanges(connection.snapshot().groupSeq);
    this.#corrector = new DriftCorrector({
      media,
      connection,
      monotonicMs: options.monotonicMs,
      ownMoves: this.#ownMoves,
      refill: this.#refill,
      loadSpeed: this.#loadSpeed,
      shownAgain: this.#shownAgain,
      aheadStartPositionMs: options.aheadStartPositionMs,
    });
    const startGate = startGateOf(media);
    this.#startGate = startGate;
    // Aside only once its welcome says it follows, or while it catches up as a follower would:
    // until then a play its page asks waits, as a leader's does, and a follower's is given up at its
    // welcome, its follower playing it.
    this.#stopStandingAside = startGate.standAsideWhile(
      () => isFollowerOf(this.#connection.snapshot()) || this.#isCatchingUp(),
    );
    this.#stopAsking = startGate.asksToPlayWhile(() => isAskedByItsGroup(connection.snapshot()));
    this.#leader = new GroupLeader({
      media,
      connection,
      ownMoves: this.#ownMoves,
      monotonicMs: options.monotonicMs,
      play: () => {
        startGate.play(() => {
          this.#corrector.startPlaying();
        });
      },
      startGate,
    });
    this.#playback = new PlaybackTold(options.delivery, options.readSound, options.readPicture);
  }

  /** Whether its film plays on a wireless receiver now, AirPlay's (D522 §2). */
  #isOnReceiver(): boolean {
    return this.#options.isOnWirelessTarget?.() === true;
  }

  /** Whether this device leads its session, as its roster says (D371 §1). */
  #isLeading(): boolean {
    return isLeaderOf(this.#connection.snapshot());
  }

  /**
   * Whether it leads, and catches up to its group after a stall the group played on through, as the
   * core says (D374, D908 §3).
   */
  #isCatchingUp(): boolean {
    return isCatchingUpOf(this.#connection.snapshot());
  }

  /**
   * The player's state as the group is told it, with the film it plays, by which it contends for its
   * session's lead (D374 §1): a leader buffers only while it cannot play on, and its stall, told while
   * its group plays, is one the core has it catch up after (LeaderCatchUp); and whether its film ended, a host's
   * player's and a guest's alike, which its leader's stops a group with nothing next (D516).
   */
  readonly playerState = (): PlayerState => {
    const isLeading = this.#isLeading();
    const isBuffering = isLeading ? this.#leader.isLoading() : this.#isBuffering();
    this.#noteBuffering(isBuffering, isLeading);
    this.#wasReportedBuffering = isBuffering;
    const remembered = this.#placeRemembered(isBuffering, isLeading);
    const loadsFaster = this.#refill.loadsFaster();
    return {
      fileId: this.#options.fileId,
      positionMs: positionMsOf(this.#media),
      isPlaying: !this.#media.paused,
      isBuffering,
      readyOnMs: this.#refill.readyOnMs(this.#media),
      ...(loadsFaster === undefined ? {} : { loadsFaster }),
      // What its corrections leave alone, a leader's as if it followed: the core judges it in step
      // within it (D911 §1).
      leavesDriftUpToMs: this.#corrector.leavesDriftUpToMs(this.#followedTuning()),
      ...(this.#options.page?.visibilityState === "hidden" ? { isPageHidden: true } : {}),
      ...remembered,
      // Its film played to its end, which its leader's stops a group with nothing next (D516).
      ...(this.#media.ended ? { isAtTheEnd: true } : {}),
      ...this.#switchingSound(isBuffering),
    };
  };

  /**
   * Says, for its state, whether it buffers for its player's seek to hear another sound (D906): until
   * it plays, or its seek ends with nothing to load.
   */
  #switchingSound(isBuffering: boolean): { readonly isSwitchingSound?: true } {
    this.#isSwitchingSound &&= isBuffering || this.#media.seeking;
    return this.#isSwitchingSound && isBuffering ? { isSwitchingSound: true } : {};
  }

  /**
   * Notes that it played along, ready and playing as its group plays, or as its leader, and says,
   * for its state, whether it ever has: a position of its own to present (D377 §4).
   */
  #placeRemembered(
    isBuffering: boolean,
    isLeading: boolean,
  ): { readonly isPlaceRemembered?: true } {
    const isPlaying = !this.#media.paused && !isBuffering;
    this.#hasPlayedAlong ||=
      isPlaying && (isLeading || this.#connection.snapshot().group?.state === "playing");
    return this.#hasPlayedAlong ? { isPlaceRemembered: true } : {};
  }

  /** Notes what holds it, or its group, up, when HoldingNotes says to (bufferingNote). */
  #noteBuffering(isBuffering: boolean, isLeading: boolean): void {
    const cause = isLeading
      ? this.#leader.loadingCause()
      : bufferingCauseOf(this.#media, this.#hasCaughtUp, this.#refill);
    const why = isBuffering ? cause : undefined;
    if (this.#holding.isToNote(why, this.#connection.snapshot()) && why !== undefined) {
      const changedMonoMs = this.#corrector.rateChangedMonoMs();
      const sinceMs =
        changedMonoMs === undefined ? undefined : this.#options.monotonicMs() - changedMonoMs;
      this.#connection.note(bufferingNote(this.#media, why, sinceMs));
    }
  }

  /** The connection changed: a command this player sent is answered once an answer was heard since. */
  readonly connectionChanged = (): void => {
    const snapshot = this.#connection.snapshot();
    if (snapshot.answersHeard !== this.#answersHeardAtCommand) {
      this.#isAwaitingGroup = false;
    }
    this.#followed.heard(snapshot.groupSeq, this.#options.monotonicMs());
    this.apply();
  };

  /** Awaits the server's answer to a command this player is sending, or will once its drag ends. */
  #awaitAnswer(): void {
    this.#isAwaitingGroup = true;
    this.#answersHeardAtCommand = this.#connection.snapshot().answersHeard;
  }

  /**
   * Puts the player where the group is now, when the group plays its film; not while held (heldByOf).
   * A leader is put nowhere: it carries out what another device asked, and loads as it would alone;
   * one catching up after a stall its group played on through follows as a follower does until the
   * core says it is in step (D374, D908 §3).
   */
  readonly apply = (): void => {
    const where = this.#whereNow();
    const heldBy = heldByOf(this.#isAwaitingGroup, this.#options.page, this.#media);
    const nowMs = this.#options.monotonicMs();
    if (where === undefined || !this.#followed.mayFollow(heldBy, nowMs, this.#connection)) {
      return;
    }
    if (this.#leaderAwaited.holds(this.#connection.snapshot(), this.#hasPlayedAlong)) {
      return; // it keeps where it was until it hears of its leader (D377 §3)
    }
    if (this.#isLeading() && !this.#catchesUp(where)) {
      this.#hasCaughtUp = true; // its person's moves are the group's from the first
      this.#loading.stop();
      this.#leader.lead(where, this.#connection.snapshot().groupSeq);
      this.#jumps.tell(this.#media, where.group, true);
      return;
    }
    if (where.group.state === "playing") {
      this.#followPlaying(where);
    } else {
      this.#corrector.holdAt(where);
    }
    this.#hasCaughtUp ||= isInStep(this.#media, where.expectedMs, where.tuning);
    this.#loading.follow(where.group.state, !this.#isBuffering());
    this.#jumps.tell(this.#media, where.group);
  };

  /**
   * Whether this leader still catches up to its group, where, after a stall the group played on
   * through (D374), following it as a follower does, nudged or sought, for as long as the core says
   * it does: once the core says it no longer does, it leads from there uncorrected, at the group's
   * rate, whatever its own projection of the group says (D908 §3).
   */
  #catchesUp(where: GroupNow): boolean {
    const isCatchingUp = this.#isCatchingUp();
    if (this.#leaderCatchUp.hasEnded(isCatchingUp)) {
      this.#corrector.setRate(
        where.group.rate,
        where,
        where.expectedMs - positionMsOf(this.#media),
      );
    }
    return isCatchingUp;
  }

  /**
   * Follows a playing group: waiting ahead of it, or playing along at once, as the group plays from
   * where its leader plays, and catching up to it, nudged or sought (D371 §2): no group names a
   * moment to start at, and none is run up to.
   */
  #followPlaying(where: GroupNow): void {
    if (this.#corrector.isWaitingAhead(where)) {
      // A player that jumped ahead to catch up waits there, paused and loading, for the group.
      if (!this.#media.paused) {
        this.#ownMoves.mark("pause", this.#options.monotonicMs());
        this.#media.pause();
      }
    } else {
      this.#corrector.play(where, this.#hasCaughtUp);
    }
  }

  /** One of the player's own events: a person's command when it leads, else a reason to apply. */
  readonly heard = (event: string): void => {
    this.#keepEvent(event);
    if (event === "playing" || event === "seeked") {
      this.#corrector.settle();
    }
    this.#shownAgain.heard(event);
    this.#noteLoading(event);
    if (this.#isReceiversScrub(event)) {
      // Neither half is its person's: the guest's pause waiting to be sent is dropped, and the
      // player put back where its group is (D523 §5).
      this.#dropPendingPause();
      this.apply();
      return;
    }
    const isOwn = this.#isOwnMove(event);
    const isDevices = !isOwn && !this.#isPersonsMove(event);
    const where = this.#whereNow();
    const command = this.#commandOf(event, isOwn, where);
    if (isDevices && command !== undefined && where !== undefined) {
      this.#undoDevicesMove(event, where);
    } else {
      this.#takePersonsMove(event, command, where);
    }
    // While its person's command waits to be sent, the player's loading is of a place the group
    // has not been told of, and would be taken for a stall: it is told once the command is sent.
    if (this.#pendingCommand === undefined) {
      this.#connection.reportState();
    }
  };

  /**
   * The group's command event makes, where it is one: none of the follower's own move, and none of a
   * player not yet once in step with its group, which moves as it loads, not as its person says: an
   * iPhone joining late jumped to where it would start, and as it may seek, sent that jump to the
   * group, which waited for everyone again (the owner's test, 2026-10-12).
   */
  #commandOf(event: string, isOwn: boolean, where: GroupNow | undefined): GroupCommand | undefined {
    return where !== undefined && !isOwn && this.#hasCaughtUp
      ? commandOfEvent(
          event,
          { media: this.#media, isHost: this.#connection.snapshot().isHost },
          where,
        )
      : undefined;
  }

  /**
   * Whether event, not the follower's own, is its person's (D630 §1): a seek or any other event is,
   * as before; a pause or a play is where a command of the page's marked it (personsMovesOf, its mark
   * used up), where the film is shown where the page's controls are not, which cannot mark it, or
   * where the device is alone in its own session (D840 §1).
   */
  #isPersonsMove(event: string): boolean {
    // The pause a film's end makes is the film's, which pauses a group from its host (the owner, 2026-11-27).
    if ((event !== "pause" && event !== "play") || (event === "pause" && this.#media.ended)) {
      return true;
    }
    const isMarked = personsMovesOf(this.#media).heard(event, this.#options.monotonicMs());
    return isMarked || this.#hasControlsBeyondThePage() || this.#isAloneInOwnSession();
  }

  /**
   * Whether the session is the device's own, not opened to others, and its roster names no other
   * player (D840 §1): opened, it is Watch Together, where a lone device's pause is its own (D841 §3).
   */
  #isAloneInOwnSession(): boolean {
    const snapshot = this.#connection.snapshot();
    return (
      this.#options.isOwnSession === true &&
      snapshot.isOpen !== true &&
      otherPlayersOf(snapshot).length === 0
    );
  }

  /** Whether the film is shown now where the page's controls are not (FollowOptions). */
  #hasControlsBeyondThePage(): boolean {
    return this.#options.hasControlsBeyondThePage?.() === true || this.#isOnReceiver();
  }

  /**
   * Undoes a pause or play of its device's, event, that would have been the group's command (D630 §2):
   * sent to nobody, noted with what was true of the page, and the player put back where its group is
   * at once, a leading one by undoing it (as leading is not hosting, D372 §4), unless its page is
   * hidden, where nothing moves it till it is shown again, a follower by applying the group.
   */
  #undoDevicesMove(event: string, where: GroupNow): void {
    const page = pageAtMove();
    this.#connection.note({
      kind: "devicesMove",
      why: event === "play" ? "play" : "pause",
      positionMs: positionMsOf(this.#media),
      ...(page === undefined ? {} : { page }),
      recentEvents: this.#recentEvents.text(),
    });
    if (this.#isLeading() && this.#options.page?.visibilityState !== "hidden") {
      this.#leader.undo(where);
    } else {
      this.apply();
    }
  }

  /**
   * Takes its person's move, event, the group's command when it is one: sent when their rights let
   * them make it; else undone, a guest's leading player put back where its group is, as leading is
   * not hosting (D372 §4), or a follower put back by applying the group.
   */
  #takePersonsMove(
    event: string,
    command: GroupCommand | undefined,
    where: GroupNow | undefined,
  ): void {
    const canMake = command !== undefined && mayLead(command, this.#options.leads);
    if (canMake) {
      this.#lead(command);
    } else if (command !== undefined && where !== undefined && this.#isLeading()) {
      this.#leader.undo(where);
    } else {
      const held = { connection: this.#connection, media: this.#media, where };
      notePlayedWhileHeld({ ...held, event, isLeading: this.#isLeading() });
      this.apply();
    }
  }

  /**
   * Whether event is of a seek or pause the follower made itself, or its start gate did holding a
   * seek until enough is loaded, not its person: no command.
   */
  #isOwnMove(event: string): boolean {
    const isMarked = this.#ownMoves.heard(event, this.#options.monotonicMs());
    return isMarked || (event === "pause" && this.#startGate.isOwnPause());
  }

  /**
   * Sends a leading player's command: a pause or a seek once no seek has followed it within
   * scrubPauseWindowMs, the last of a drag. Until then the player is left where its person put it.
   */
  #lead(command: GroupCommand): void {
    if (command.command !== "pause" && command.command !== "seek") {
      this.#send(command);
      return;
    }
    clearTimeout(this.#pendingCommand);
    this.#awaitAnswer();
    this.#pendingKind = command.command;
    this.#pendingCommand = setTimeout(() => {
      this.#pendingCommand = undefined;
      this.#pendingKind = undefined;
      this.#send(command);
    }, sendAfterMs(command));
  }

  /**
   * The browser paused the video itself, not its person: iOS as its full-screen player closes, a
   * pause sent for everyone each time a guest left full screen (the owner's test, 2026-10-11), and
   * as its page is hidden (2026-10-12). A pause waiting to be sent is dropped and the video is put
   * back where the group is; a pause to come is its device's, undone and noted as any other (D630 §2),
   * except where the film is shown where the page's controls are not, whose unmarked pauses are its
   * person's (D630 §1): there it is the player's own.
   */
  readonly browserPaused = (): void => {
    this.#dropPendingPause();
    if (this.#hasControlsBeyondThePage()) {
      this.#ownMoves.mark("pause", this.#options.monotonicMs());
    }
    this.apply();
  };

  /** Drops a pause waiting to be sent, if one waits: it was not its person's. */
  #dropPendingPause(): void {
    if (this.#pendingKind === "pause") {
      clearTimeout(this.#pendingCommand);
      this.#pendingCommand = undefined;
      this.#pendingKind = undefined;
      this.#isAwaitingGroup = false;
    }
  }

  /**
   * Whether event is the second half of an AirPlay receiver's scrub: its bar moves the film as a
   * pause, then a play at the new place 0.1–0.3 s later, with no seeking (the lab's E4), so a play
   * heard while its pause waits to be sent (browserPauseWindowMs), no seek since, on a receiver.
   */
  #isReceiversScrub(event: string): boolean {
    return event === "play" && this.#pendingKind === "pause" && this.#isOnReceiver();
  }

  /**
   * The page was hidden, where hiding pauses its film, or shown again, and then put where its group
   * is, not paused till its next check (VQ105): the group is told at once (D372 §2, §5).
   */
  readonly visibilityChanged = (isHidden: boolean): void => {
    this.#shownAgain.set(!isHidden && !this.#isLeading());
    if (isHidden) {
      this.browserPaused();
    } else {
      this.apply();
    }
    this.#connection.reportState();
  };

  /**
   * Each checkDriftEveryMs: applies the group, and tells it this player's state while it waits (D247
   * §4), while this is the host's player following a guest's lead, to be seen in step (D372 §3),
   * while it leads stalled, to have its lead handed on past the grace (D373 §2), and while it leads
   * catching up, to be seen in step (D374).
   */
  readonly tick = (): void => {
    this.#noteMarksExpired();
    this.#loadSpeed.sample(this.#media, this.#options.monotonicMs());
    this.apply();
    const snapshot = this.#connection.snapshot();
    const isStalledLeader = this.#wasReportedBuffering === true && this.#isLeading();
    const isToTell = isHostAwaitingLead(snapshot) || isStalledLeader || this.#isCatchingUp();
    if (snapshot.group?.state === "waiting" || isToTell) {
      this.#connection.reportState();
    }
  };

  /**
   * Notes each mark given up, its move having fired no event: the follower's own seeks and pauses
   * (D268 §4; its plays, which a playing group's play need not fire, are dropped unsaid), and its
   * person's pauses and plays (D630 §1).
   */
  #noteMarksExpired(): void {
    const nowMs = this.#options.monotonicMs();
    for (const move of this.#ownMoves.expired(nowMs)) {
      if (move !== "play") {
        this.#connection.note({ kind: "ownMarkExpired", why: move });
      }
    }
    for (const move of personsMovesOf(this.#media).expired(nowMs)) {
      if (move !== "seek") {
        this.#connection.note({ kind: "personsMarkExpired", why: move });
      }
    }
  }

  /** The browser loaded more: it moves nothing, and tells the group only if it made it ready. */
  readonly loaded = (): void => {
    this.#noteLoading("progress");
    this.#loadSpeed.sample(this.#media, this.#options.monotonicMs());
    if (this.#pendingCommand === undefined && this.#isBuffering() !== this.#wasReportedBuffering) {
      this.#connection.reportState();
    }
  };

  /**
   * How it plays its film, for a cast's remote (D371 §4), naming the playback it plays by; undefined
   * where it was given no delivery to say. Said apart from its state, as it changes (D905 §4).
   */
  readonly playback = (): PlaybackReport | undefined =>
    withPlaybackId(this.#playback.report(), this.#options.playbackId);

  /** Its player began another quality: told the session with its playback, for a cast's remote. */
  readonly qualitySwitched = (event: Event): void => {
    if (this.#playback.heard(event)) {
      this.#connection.reportPlayback();
    }
  };

  /** A chunk loaded: how fast the link carries the film, for when it is ready after a seek. */
  readonly chunkLoaded = (loaded: ChunkLoaded): void => {
    this.#refill.chunkLoaded(loaded);
    this.#loadSpeed.chunkLoaded(loaded);
  };

  /**
   * The player moves the video itself: the seeking that follows is not its person's; moved to switch
   * its sound, its refill after is the switch's, not a stall (D906).
   */
  readonly playerMovedItself = (event: Event): void => {
    this.#ownMoves.mark("seek", this.#options.monotonicMs());
    if (movedItselfByOf(event) === "soundSwitch") {
      this.#isSwitchingSound = true;
    }
  };

  /** Stops what is pending, as the follower stops. */
  readonly stop = (): void => {
    clearTimeout(this.#pendingCommand);
    this.#loading.stop();
    this.#stopStandingAside();
    this.#stopAsking();
  };

  /**
   * Starts refilling at a stall or a seek, and ends it once enough is loaded ahead; times how long
   * its own seek took to load.
   */
  #noteLoading(event: string): void {
    this.#corrector.notedProgress();
    this.#refill.heard(event, this.#media);
  }

  /** Whether the player holds the group up: not yet caught up, loading, or refilling. */
  #isBuffering(): boolean {
    const media = this.#media;
    return (
      !this.#hasCaughtUp ||
      media.readyState < HAVE_FUTURE_DATA ||
      media.seeking ||
      this.#refill.isShort(media)
    );
  }

  #send(command: GroupCommand): void {
    this.#awaitAnswer();
    if (command.command === "seek" && this.#isLeading()) {
      this.#leader.sentSeek(command.positionMs);
    }
    this.#connection.command(command);
    if (command.command === "pause" || command.command === "seek" || command.command === "play") {
      // Which of its player's events made the command: a host's play stopped 0.4 s later by a
      // pause no one could say the source of (the owner's tests, 2026-10-08).
      this.#connection.note({
        kind: "leaderCommand",
        why: command.command,
        recentEvents: this.#recentEvents.text(),
      });
    }
    this.#connection.reportState();
  }

  /** Keeps event, its time and whether the follower made it, among its recent events. */
  #keepEvent(event: string): void {
    const nowMs = this.#options.monotonicMs();
    this.#recentEvents.keep(event, this.#ownMoves.isOwn(event, nowMs), nowMs);
  }

  #whereNow(): GroupNow | undefined {
    const snapshot = this.#connection.snapshot();
    const { group } = snapshot;
    if (group?.fileId !== this.#options.fileId) {
      return undefined;
    }
    const nowMs = this.#options.monotonicMs();
    return {
      group,
      nowMs,
      expectedMs: expectedGroupPositionMs(snapshot, nowMs) ?? group.positionMs,
      tuning: this.#followedTuning(),
    };
  }

  /** The tuning it follows by: on a wireless receiver its drift is left alone up to about 2 s (D522 §2). */
  #followedTuning(): SyncTuning {
    return followedTuning(this.#connection.snapshot().tuning, this.#isOnReceiver());
  }
}
