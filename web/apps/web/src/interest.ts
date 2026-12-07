// SPDX-License-Identifier: MPL-2.0

import { sayInterestOf as sayPlayersInterestOf, type SaidInterest } from "@orpheum/sdk";

import { isPressKeepersPause } from "./start-refused.ts";

// A player's interest, its saying and its sending, are the SDK's, which the player's playback
// session uses too (playback-assembled-once.md phase 3a).
export { sendInterest, type SaidInterest } from "@orpheum/sdk";

/**
 * Says what the video's player wants as it pauses, plays again and seeks (the SDK's sayInterestOf),
 * the pause that keeps the press for the start said of nobody: it is the page's, not the person's.
 * Returns the stopping.
 */
export function sayInterestOf(
  video: HTMLVideoElement,
  say: (said: SaidInterest) => void,
): () => void {
  return sayPlayersInterestOf(video, say, isPressKeepersPause);
}

// The one way a player lets go of its playback is the SDK's, which the Google Cast receiver uses too.
export { leavePlayback, type LeftFor } from "@orpheum/sdk";
