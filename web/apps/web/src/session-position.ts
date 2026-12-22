// SPDX-License-Identifier: MPL-2.0

import {
  expectedGroupPositionMs,
  type TogetherSnapshot,
} from "@orpheum/sdk/together-connection-snapshot";
import { useEffect, useState } from "react";

import { monotonicMs } from "./use-together.ts";

// Where a session's film stands now, moved on by the clock while it plays: what a session's remote
// (now-playing-read.tsx) and a cast's castee page show.

/** How often a remote's position moves on while the film plays, in ms: a clock's second. */
const tickEveryMs = 1000;

/**
 * Where the session's film is now, moved on each second while it plays; undefined while unknown.
 * Where isHeard is false its time stands where the last second left it (D550).
 */
export function usePositionNow(
  snapshot: TogetherSnapshot | undefined,
  isHeard = true,
): number | undefined {
  const [nowMs, setNowMs] = useState(monotonicMs);
  const isPlaying = snapshot?.group?.state === "playing" && isHeard;
  useEffect(() => {
    if (!isPlaying) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(monotonicMs());
    }, tickEveryMs);
    return () => {
      clearInterval(timer);
    };
  }, [isPlaying]);
  if (snapshot?.group === undefined || snapshot.group.state === "idle") {
    return undefined;
  }
  return expectedGroupPositionMs(snapshot, Math.max(nowMs, snapshot.groupReceivedMonoMs));
}
