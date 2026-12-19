// SPDX-License-Identifier: MPL-2.0

/*
 * The hand-over's card where the film plays (R33, R34, D752 §12): the session store's hand-over as the
 * player shows it, over the film still playing here. While the screen is asked, it counts down what
 * is left of castTakenWithinMs from when it was asked, with Cancel; unanswered or refused, it says so,
 * with Try again and Pick another, which open Cast's dialog. Cancel, the screen's no and the 30 s each
 * leave the film playing here where it is: the store keeps its round and its place (outputAfter).
 */

import { useEffect, useState, type JSX, type ReactNode } from "react";

import type { HandOverPhase } from "./cast-hand-over-note.tsx";
import { monotonicMs } from "./monotonic-clock.ts";
import { HandOverCard } from "./player-hand-over-card.tsx";
import { castTakenWithinMs, type SessionOutput } from "./session-output.ts";
import { useSessionOutput } from "./session-store.ts";
import { CastDialog } from "./start-dialog-code.tsx";

/** How often the countdown is read again: each second it shows. */
const countedEveryMs = 1_000;

/**
 * Where the hand-over stands for its card at nowMs (the device's monotonic clock), and its cast;
 * undefined where none is asked and none ended unanswered or refused: a cancelled one, one the screen
 * took, the session's other end and a lost one say nothing here (the asking's line says the last).
 */
export function handOverPhaseOf(
  output: SessionOutput,
  nowMs: number,
): { readonly castId: number; readonly phase: HandOverPhase } | undefined {
  const { where, ended } = output;
  if (where.kind === "handingOver") {
    // a clock read before the asking reads as its start
    const leftMs = castTakenWithinMs - Math.max(0, nowMs - where.startedAt);
    return {
      castId: where.castId,
      phase: { phase: "waiting", screen: where.name, leftMs, atMs: where.atMs },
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

/**
 * The hand-over's phases a card shows: every one, over the film; the asking's alone (waiting), the
 * phone's player's in its pad's place (R44); or the ones after it (outcomes), the phone's player
 * then showing the asking's card in its pad's place, not a second over the film.
 */
export type HandOverPhasesShown = "every" | "waiting" | "outcomes";

/**
 * The hand-over's card in the player, and on the phone's player in place of its pad: in the phases
 * shows names, otherwise (nothing where not given) while no hand-over is asked or just ended
 * unanswered or refused, or while it stands in a phase not shown. Try again and Pick another put the
 * card away and open Cast's dialog, the film as it plays here.
 */
export function PlayerHandOver(props: {
  readonly shows: HandOverPhasesShown;
  readonly otherwise?: ReactNode;
}): JSX.Element | null {
  const { shows, otherwise = null } = props;
  const output = useSessionOutput();
  const nowMs = useCountedNow(output.where.kind === "handingOver");
  const [putAwayCastId, setPutAwayCastId] = useState<number | undefined>(undefined);
  const [isPicking, setIsPicking] = useState(false);
  const shown = handOverPhaseOf(output, nowMs);
  if (isPicking) {
    return (
      <CastDialog
        onClose={() => {
          setIsPicking(false);
        }}
      />
    );
  }
  if (
    shown === undefined ||
    shown.castId === putAwayCastId ||
    (shows !== "every" && (shown.phase.phase === "waiting") !== (shows === "waiting"))
  ) {
    return <>{otherwise}</>;
  }
  const pick = (): void => {
    setPutAwayCastId(shown.castId);
    setIsPicking(true);
  };
  return (
    <HandOverCard key={shown.castId} castId={shown.castId} phase={shown.phase} onPick={pick} />
  );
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
