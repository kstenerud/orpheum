// SPDX-License-Identifier: MPL-2.0

/*
 * Where the hand-over stands for its card in the player (R33, R34, D752 §12), for PlayerHandOver
 * (player-hand-over.tsx) to draw: the session store's hand-over read against the device's monotonic
 * clock, read again each second while the screen is asked.
 */

import { useEffect, useState } from "react";

import { monotonicMs } from "./monotonic-clock.ts";
import { castTakenWithinMs, type SessionOutput } from "./session-output.ts";
import { useSessionOutput } from "./session-store.ts";

/**
 * Where a hand-over stands: asked, with the time left and where it picks up (undefined: at the film's
 * kept place, not said); unanswered; refused.
 */
export type HandOverPhase =
  | {
      readonly phase: "waiting";
      readonly screen: string;
      readonly leftMs: number;
      readonly sentFromPositionMs: number | undefined;
    }
  | { readonly phase: "noAnswer"; readonly screen: string }
  | { readonly phase: "declined"; readonly screen: string };

/** How often the countdown is read again: each second it shows. */
const countedEveryMs = 1_000;

/**
 * Where the hand-over stands for its card at nowMs (the device's monotonic clock), and its cast;
 * undefined where none is asked and none ended unanswered or refused: a cancelled one, one the screen
 * took, the session's other end and a lost one say nothing here (the asking's line says the last).
 */
function handOverPhaseOf(
  output: SessionOutput,
  nowMs: number,
): { readonly castId: number; readonly phase: HandOverPhase } | undefined {
  const { where, ended } = output;
  if (where.kind === "handingOver") {
    // a clock read before the asking reads as its start
    const leftMs = castTakenWithinMs - Math.max(0, nowMs - where.startedMonoMs);
    return {
      castId: where.castId,
      phase: {
        phase: "waiting",
        screen: where.name,
        leftMs,
        sentFromPositionMs: where.sentFromPositionMs,
      },
    };
  }
  if (where.kind !== "here" || ended === undefined) {
    return undefined;
  }
  switch (ended.reason) {
    case "unanswered":
      return { castId: ended.castId, phase: { phase: "noAnswer", screen: ended.name } };
    case "declined":
      return { castId: ended.castId, phase: { phase: "declined", screen: ended.name } };
    case "ended":
    case "lost":
      return undefined;
  }
}

/** The hand-over's phase as its card shows it now, read again each second while it counts down. */
export function useHandOverPhase(): ReturnType<typeof handOverPhaseOf> {
  const output = useSessionOutput();
  const nowMs = useCountedNow(output.where.kind === "handingOver");
  return handOverPhaseOf(output, nowMs);
}

/** The device's monotonic clock, read again each second while isCounting. */
function useCountedNow(isCounting: boolean): number {
  const [nowMs, setNowMs] = useState(monotonicMs);
  useEffect(() => {
    if (!isCounting) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(monotonicMs());
    }, countedEveryMs);
    return () => {
      clearInterval(timer);
    };
  }, [isCounting]);
  return nowMs;
}
