// SPDX-License-Identifier: MPL-2.0

import {
  expectedGroupPositionMs,
  type TogetherSnapshot,
  type ViewersStartAsked,
} from "@orpheum/sdk";

import { soloStartWindow } from "./watching.ts";

/**
 * How far ahead of its playing group a viewer's first start asks to begin, before any catch-up of
 * its tab measured its link (D628 §4): about what a start takes to load, so it begins where the group
 * will be as it is ready, not behind it.
 */
export const firstJoinLeadMs = 2000;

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

/**
 * Where a Watch Together viewer's start asks to begin (D628 §4). With its group playing: the group's
 * position now plus a lead, keptLeadMs, the one its tab's last catch-up measured (catchUpLeadKept),
 * else firstJoinLeadMs; its window reaching back to the group's own position and never further, and
 * startAheadOfPointMs ahead, the two at most startWindowAtMostMs together. With its group paused: the
 * group's position, in a person's own window (soloStartWindow), the follower then seeking to the
 * group's position exactly as it holds.
 */
export function viewersStartOf(
  snapshot: TogetherSnapshot,
  nowMs: number,
  keptLeadMs: number | undefined,
): ViewersStart {
  const groupMs = Math.max(0, Math.round(expectedGroupPositionMs(snapshot, nowMs) ?? 0));
  if (snapshot.group?.state !== "playing") {
    return { asked: { startPointMs: groupMs, ...soloStartWindow }, isAheadOfPlayingGroup: false };
  }
  const leadMs = Math.round(keptLeadMs ?? firstJoinLeadMs);
  const startBehindMs = Math.min(leadMs, startWindowAtMostMs);
  const startAheadMs = Math.min(startAheadOfPointMs, startWindowAtMostMs - startBehindMs);
  return {
    asked: { startPointMs: groupMs + leadMs, startBehindMs, startAheadMs },
    isAheadOfPlayingGroup: true,
  };
}

/**
 * Where a viewer's player begins, at the place the core answered (resumePositionMs), its ladder
 * starting there; and, where its start asked ahead of its playing group, where it waits for the group
 * (FollowOptions.startsAheadAtMs, D628 §4).
 */
export function viewersStartPlace(
  start: ViewersStart,
  answeredMs: number,
): { readonly ladderStartMs: number; readonly startsAheadAtMs: number | undefined } {
  return {
    ladderStartMs: answeredMs,
    startsAheadAtMs: start.isAheadOfPlayingGroup ? answeredMs : undefined,
  };
}
