// SPDX-License-Identifier: MPL-2.0

/** How a device follows its group, as the server's settings said when it was welcomed (D250 §1). */
export interface SyncTuning {
  /** How far off the group's position a player is left alone. */
  readonly leaveDriftUpToMs: number;
  /** The most a nudge plays faster or slower, as a percent of the group's rate. */
  readonly nudgeMostPercent: number;
  /** How far off a player seeks rather than nudges. */
  readonly seekDriftBeyondMs: number;
  /**
   * How far off the group's position a player that corrects by seeks alone is left alone: one
   * whose rate's changes cost it more than leaveDriftUpToMs (D268 §2).
   */
  readonly seekOnlyLeaveDriftUpToMs: number;
  /**
   * How far off the group's position a player whose film plays on a wireless receiver, AirPlay's, is
   * left alone, nudged or sought by nothing (D522 §2): the receiver's position reaches the page late
   * and lands its seeks short. The core holds such a player in step within it too (D911 §2).
   */
  readonly receiverLeaveDriftUpToMs: number;
  /** How full a player catching up aims to have its buffer when the group reaches it, in percent. */
  readonly catchUpBufferPercent: number;
  /**
   * How long after it starts playing, finishes a seek or changes its rate a player's position is
   * not read for drift: Safari's stands still for up to 250 ms then (D250 §7).
   */
  readonly settleAfterChangeMs: number;
  /** Whether a nudged player's sound keeps its pitch (D250 §7). */
  readonly shouldNudgeKeepPitch: boolean;
  /**
   * Whether the browser cancels echo on the microphone for voice: headphones need none (D63), and
   * on Android it makes a call of it.
   */
  readonly shouldCancelMicrophoneEcho: boolean;
  /** Whether the browser's gain control and noise suppression work on the microphone for voice. */
  readonly shouldBrowserLevelMicrophone: boolean;
}

/** The tuning a device follows by before its welcome says, or where it says none: the settings' starting values. */
export const startingTuning: SyncTuning = {
  leaveDriftUpToMs: 150,
  nudgeMostPercent: 10,
  seekDriftBeyondMs: 3000,
  seekOnlyLeaveDriftUpToMs: 400,
  receiverLeaveDriftUpToMs: 2000,
  catchUpBufferPercent: 80,
  settleAfterChangeMs: 300,
  shouldNudgeKeepPitch: true,
  shouldCancelMicrophoneEcho: false,
  shouldBrowserLevelMicrophone: true,
};
