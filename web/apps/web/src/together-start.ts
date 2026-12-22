// SPDX-License-Identifier: MPL-2.0

import type { ViewersStartAsked } from "@orpheum/sdk/playback-request";
import { soloStartWindow } from "@orpheum/sdk/start-window";
import {
  expectedGroupPositionMs,
  type TogetherSnapshot,
} from "@orpheum/sdk/together-connection-snapshot";

/**
 * How far ahead of its playing group a viewer's start asks to begin on a device that has measured no
 * start of its own (D631 §3, D628 §4): about what a start takes to load, so it begins where the group
 * will be as it is ready, not behind it.
 */
export const firstJoinLeadMs: number = 2000;

/**
 * What a viewer's start asks ahead of its playing group beyond what the device's last starts needed
 * (D631 §3): it is ready a little before its group arrives, not as it passes.
 */
export const startLeadMarginMs: number = 500;

/** The least a viewer's start asks ahead of its playing group, however fast its device (D631 §3). */
export const startLeadAtLeastMs: number = 1000;

/** The most a viewer's start asks ahead of its playing group, however slow its device (D631 §3). */
export const startLeadAtMostMs: number = 8000;

/**
 * How far ahead of its playing group a viewer's start asks to begin, given what its device's last
 * starts needed (startNeededMemory, D631 §2): that and startLeadMarginMs, never under
 * startLeadAtLeastMs nor over startLeadAtMostMs; firstJoinLeadMs where the device measured none.
 */
export function startLeadOf(neededMs: number | undefined): number {
  if (neededMs === undefined) {
    return firstJoinLeadMs;
  }
  const leadMs = Math.round(neededMs + startLeadMarginMs);
  return Math.min(startLeadAtMostMs, Math.max(startLeadAtLeastMs, leadMs));
}

/**
 * How far ahead of its point a viewer's start lets the core begin it, on a chunk's start (D628 §4):
 * a chunk start a little ahead is one the viewer waits at for the group, never one it must catch up to.
 */
export const startAheadOfPointMs = 8000;

/**
 * How wide a viewer's start window may be, behind and ahead together (D628 §4): a start never waits
 * longer than this for its group; within the 10 s the core takes on each side.
 */
export const startWindowAtMostMs = 10_000;

/** Where a viewer's start asks to begin, and whether it begins ahead of its playing group to wait. */
export interface ViewersStart {
  readonly asked: ViewersStartAsked;
  /** Whether the group plays: the start then begins at or ahead of it, and waits there for it. */
  readonly isAheadOfPlayingGroup: boolean;
}

/** What a device's last starts and seeks needed, by its memories of them (D631 §2, D802); undefined where it measured none. */
export interface DeviceNeeded {
  readonly startMs: number | undefined;
  readonly seekMs: number | undefined;
}

/**
 * Where a Watch Together viewer's start asks to begin (D628 §4). With its group playing: the group's
 * position now plus a lead by what its device's last starts needed, needed.startMs (startLeadOf, D631
 * §3); its window reaching back to the group's own position and never further, and ahead by what its
 * device's last seeks needed, needed.seekMs, at most startAheadOfPointMs and all of it where it has
 * measured none (D802): a chunk's start further ahead would keep it waiting there for its group
 * longer than a seek inside the chunk holding the point takes, which the core then answers (D628
 * §2), the follower seeking on to its group from it. The two at most startWindowAtMostMs together.
 * With its group paused: the group's position, in a person's own window (soloStartWindow), the
 * follower then seeking to the group's position exactly as it holds.
 */
export function viewersStartOf(
  snapshot: TogetherSnapshot,
  nowMs: number,
  needed: DeviceNeeded,
): ViewersStart {
  const groupMs = Math.max(0, Math.round(expectedGroupPositionMs(snapshot, nowMs) ?? 0));
  if (snapshot.group?.state !== "playing") {
    return { asked: { startPointMs: groupMs, ...soloStartWindow }, isAheadOfPlayingGroup: false };
  }
  const leadMs = startLeadOf(needed.startMs);
  const startBehindMs = Math.min(leadMs, startWindowAtMostMs);
  const startAheadMs = Math.min(
    startAheadOfPointMs,
    needed.seekMs ?? startAheadOfPointMs,
    startWindowAtMostMs - startBehindMs,
  );
  return {
    asked: { startPointMs: groupMs + leadMs, startBehindMs, startAheadMs },
    isAheadOfPlayingGroup: true,
  };
}

/**
 * Where a viewer's player begins, at the place the core answered (resumePositionMs), its ladder
 * starting there; and, where its start asked ahead of its playing group, where it waits for the group
 * (FollowOptions.aheadStartPositionMs, D628 §4).
 */
export function viewersStartPlace(
  start: ViewersStart,
  answeredMs: number,
): { readonly ladderStartPositionMs: number; readonly aheadStartPositionMs: number | undefined } {
  return {
    ladderStartPositionMs: answeredMs,
    aheadStartPositionMs: start.isAheadOfPlayingGroup ? answeredMs : undefined,
  };
}
