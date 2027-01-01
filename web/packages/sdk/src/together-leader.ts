// SPDX-License-Identifier: MPL-2.0

/**
 * A session's leader, the screen that is the film (D371 §1): it plays as a device plays a film alone,
 * starting when it is ready and buffering as it needs, never held, sought to the group's place, run
 * up or nudged, and the group's position is its own, which the server reads from its state. What
 * another device asks of the group, a cast's remote or a guest given the right, it carries out once,
 * as its own press (D371 §4). Kept apart from the follower (together-follow.ts), which leads by it
 * while its session's roster says this device leads. Every cast to a Fire TV of 2026-10-28 that went
 * wrong was a move of the group's made on its one screen: a nudge, a hold's seek back, a run-up's
 * jump, a start's play, pause and play (D371).
 */

import type { StartGate } from "./start-gate.ts";
import type { PlaybackPicture } from "./playback-picture.ts";
import type { PlaybackSound } from "./playback-sound.ts";
import type { GroupView, PlaybackReport, SyncTuning } from "./together.ts";
import type { TogetherConnection } from "./together-connection.ts";
import type { GroupNow } from "./together-lead.ts";
import { positionMsOf, type FollowedMedia } from "./together-media.ts";
import type { BufferingCause } from "./together-notes.ts";
import type { OwnMoves } from "./together-own-moves.ts";
import { qualitySwitchedOf, type QualitySwitched } from "./together-player-events.ts";
import { HAVE_FUTURE_DATA } from "./media-element.ts";

/** What a leader moves its player by, as its follower holds them. */
export interface LeaderParts {
  readonly media: FollowedMedia;
  readonly connection: Pick<TogetherConnection, "note">;
  /** The follower's marks on its own moves, so its carrying out is never taken for a person's. */
  readonly ownMoves: Pick<OwnMoves, "mark">;
  readonly monotonicMs: () => number;
  /**
   * Plays the player, muted if the browser will not play it with sound, once its start gate has
   * enough loaded ahead (start-gate.ts).
   */
  readonly play: () => void;
  /** Its player's start gate: whether a play waits on it, and giving that play up. */
  readonly startGate: Pick<StartGate, "isWaiting" | "cancel">;
}

/** A leading player: what of its group's changes it carries out, and whether it loads. */
export class GroupLeader {
  readonly #parts: LeaderParts;
  /** The change of its group it last carried out, or found as it began to lead; undefined before. */
  #carriedOutSeq: number | undefined = undefined;
  /** Whether it has found its group yet, as it began to lead. */
  #hasJoined = false;
  /**
   * Where each of its own seeks sent to its group went, oldest first, until its group's change for
   * it comes: a second seek sent before the change for the first leaves the first its own too.
   */
  #ownSeeksToMs: number[] = [];

  constructor(parts: LeaderParts) {
    this.#parts = parts;
  }

  /**
   * Leads where its group is, at the group's change seq: the first time, it takes the group's place
   * as it joins it, should it be far from it, and plays or pauses as the group does; then each change
   * once, carried out as its own press, a seek to where it was asked, a pause, a play. It moves for
   * nothing else, so its own stall, its own seek and its own start move the group, never it.
   */
  lead(where: GroupNow, seq: number | undefined): void {
    if (this.#hasJoined && seq === this.#carriedOutSeq) {
      return;
    }
    if (this.#hasJoined) {
      this.#seekAsAsked(where.group, where.tuning);
    } else {
      this.#joinAt(where);
    }
    this.#hasJoined = true;
    this.#carriedOutSeq = seq;
    this.#playOrPauseAs(where.group);
  }

  /**
   * Its own seek, sent to its group as a command: the group's change for it is its own, carried out
   * already, not another device's to seek to.
   */
  sentSeek(toMs: number): void {
    this.#ownSeeksToMs.push(toMs);
  }

  /**
   * Undoes its person's play, pause or seek their link withholds (D372 §4): back to where its group
   * is, playing or paused as the group is. A guest's leading player carries the film's clock, never
   * a right the host kept.
   */
  undo(where: GroupNow): void {
    if (
      Math.abs(where.expectedMs - positionMsOf(this.#parts.media)) > where.tuning.leaveDriftUpToMs
    ) {
      this.#seek(where.expectedMs, "undone");
    }
    this.#playOrPauseAs(where.group);
  }

  /**
   * Whether its player cannot play on now: loading, seeking, or waiting for enough loaded ahead to
   * start on, which holds its group where it is.
   */
  isLoading(): boolean {
    const { media, startGate } = this.#parts;
    return media.readyState < HAVE_FUTURE_DATA || media.seeking || startGate.isWaiting();
  }

  /** Why it cannot play on now, while it cannot (isLoading). */
  loadingCause(): BufferingCause {
    return this.#parts.media.seeking ? "seeking" : "notReady";
  }

  /**
   * Takes the group's place as it joins a group already under way, should it be beyond the seek
   * threshold from it, as a film starts from where it is resumed: a host's player opened again on a
   * film the group played on without it, from where it was left (D364 §15). A group held for want of
   * a player and resumed as this one came back is under way too: it stands where the core held it,
   * or where this player presented a place of its own (D375 §2, D377 §4), never where the page
   * began. A cast's receiver that waited for its OK began where its sender stood as it cast, and
   * moved the session back to there as it played, by the 23 s it waited (staging, 2026-12-28). Any
   * other group standing for its leader is this player's own film put on, or one it is to start,
   * and is joined where it is.
   */
  #joinAt(where: GroupNow): void {
    const { state, event } = where.group;
    const isUnderWay =
      state === "playing" ||
      state === "paused" ||
      (state === "waiting" && event === "resumedOnReturn");
    if (
      isUnderWay &&
      Math.abs(where.expectedMs - positionMsOf(this.#parts.media)) > where.tuning.seekDriftBeyondMs
    ) {
      this.#seek(where.expectedMs, "join");
    }
  }

  /**
   * Seeks where another device's seek asked, as its own press, unless it is there already. Its own
   * seek's change is no other's: a Fire TV leading a cast sought back about 200 ms after each of its
   * own 10 s skips, its group's change for the skip coming as it had played on past where it went
   * (staging, 2026-10-28, 18:32:39 and 18:32:44). A cast's remote is its person's too, so the
   * change's member cannot tell them apart; where its own seeks went can, each of them: two skips in
   * a row, the second sent before the change for the first came, took the first's change for
   * another device's and jumped back to it. A change for one of its own seeks answers it and every
   * one sent before it, which the server has passed; another seek's change ends the wait for all.
   */
  #seekAsAsked(group: GroupView, tuning: SyncTuning): void {
    if (group.event !== "seeked") {
      return;
    }
    const ownAt = this.#ownSeeksToMs.findIndex((toMs) => Math.abs(group.positionMs - toMs) <= 1);
    this.#ownSeeksToMs = ownAt < 0 ? [] : this.#ownSeeksToMs.slice(ownAt + 1);
    const isFar =
      Math.abs(group.positionMs - positionMsOf(this.#parts.media)) > tuning.leaveDriftUpToMs;
    if (isFar && ownAt < 0) {
      this.#seek(group.positionMs, "command");
    }
  }

  /** Pauses as a paused group asks, and plays as a group to play asks, unless it does already. */
  #playOrPauseAs(group: GroupView): void {
    const { media, ownMoves, monotonicMs, play } = this.#parts;
    if (media.playbackRate !== group.rate) {
      media.playbackRate = group.rate;
    }
    if (group.state === "paused") {
      this.#parts.startGate.cancel(); // a start waiting to play stays paused
    }
    if (group.state === "paused" && !media.paused) {
      ownMoves.mark("pause", monotonicMs());
      media.pause();
    } else if (
      (group.state === "playing" || group.state === "waiting") &&
      media.paused &&
      !media.ended
    ) {
      // Its play event is the leader's own, never its person's play at a group that is paused by then.
      ownMoves.mark("play", monotonicMs());
      play();
    }
  }

  #seek(toMs: number, why: "join" | "command" | "undone"): void {
    const { media, connection, ownMoves, monotonicMs } = this.#parts;
    connection.note({ kind: "sought", positionMs: positionMsOf(media), toMs, why });
    ownMoves.mark("seek", monotonicMs());
    media.currentTime = Math.max(0, toMs) / 1000;
  }
}

/**
 * A leader's catching up to its group after a stall the group played on through (D374): the group
 * waits for no one's stall while another device plays the film (D373 §1), so a leader that plays
 * again within its grace, still leading, is behind its group, and catches up to it as a follower
 * does, nudged or sought, before it leads again from there; the server's group moves on its own clock
 * meanwhile, never stepping back for the stall, so no one sees a stretch twice. The core alone judges
 * when it is caught up, and says while it holds the leader catching up on the leader's roster device
 * (isCatchingUp, D908, D909): the page follows while the core says so and leads uncorrected once it no
 * longer does, whatever its own projection of the group says, for two judges could disagree for good
 * (flakes.md F4). A change of the group, or the lead passing, the core ends it by too (D908 §4).
 */
export class LeaderCatchUp {
  /** Whether the core held this leader catching up when last told. */
  #wasCatchingUp = false;

  /**
   * Takes the core's word, isCatchingUp, as the leader leads; whether that word ended a catch-up
   * since last told, by which the leader leaves the rate it was nudged at for its group's.
   */
  hasEnded(isCatchingUp: boolean): boolean {
    const hasEnded = this.#wasCatchingUp && !isCatchingUp;
    this.#wasCatchingUp = isCatchingUp;
    return hasEnded;
  }
}

/**
 * How a player plays its film, as it tells its session for a cast's remote to show (D371 §4): the
 * delivery it was given, and the quality it plays and the link it estimated as it chose it, from
 * its player's word of each quality it begins (playerSwitchedQualityEvent).
 */
export class PlaybackTold {
  readonly #delivery: PlaybackReport["delivery"] | undefined;
  readonly #readSound: (() => PlaybackSound | undefined) | undefined;
  readonly #readPicture: (() => PlaybackPicture | undefined) | undefined;
  #quality: QualitySwitched | undefined = undefined;

  /**
   * readSound says how the film sounds now, and readPicture what it shows that may be chosen, for
   * its remote to show and change; each absent, nothing.
   */
  constructor(
    delivery: PlaybackReport["delivery"] | undefined,
    readSound?: () => PlaybackSound | undefined,
    readPicture?: () => PlaybackPicture | undefined,
  ) {
    this.#delivery = delivery;
    this.#readSound = readSound;
    this.#readPicture = readPicture;
  }

  /** Keeps the quality a playerSwitchedQualityEvent says its player began; whether it said one. */
  heard(event: Event): boolean {
    const switched = qualitySwitchedOf(event);
    this.#quality = switched ?? this.#quality;
    return switched !== undefined;
  }

  /** How the player plays its film, or undefined where it was given no delivery to say. */
  report(): PlaybackReport | undefined {
    const quality = this.#quality;
    const sound = this.#readSound?.();
    const picture = this.#readPicture?.();
    return this.#delivery === undefined
      ? undefined
      : {
          delivery: this.#delivery,
          ...(quality === undefined ? {} : { qualityKbps: quality.qualityKbps }),
          ...(quality?.linkEstimateKbps === undefined
            ? {}
            : { linkKbps: quality.linkEstimateKbps }),
          ...(sound === undefined ? {} : { sound }),
          ...(picture === undefined ? {} : { picture }),
        };
  }
}

/**
 * A player's playback as it tells its session, naming the playback it plays by where playbackId
 * is given, for a cast's remote to put in its problem report and the core's lines of it to be found
 * (proposals-2026-12-02 E6); undefined where report is.
 */
export function withPlaybackId(
  report: PlaybackReport | undefined,
  playbackId: number | undefined,
): PlaybackReport | undefined {
  return report === undefined || playbackId === undefined ? report : { playbackId, ...report };
}
