// SPDX-License-Identifier: MPL-2.0

/*
 * The hand-over's card where the film plays (R33, R34, D752 §12): the session store's hand-over as the
 * player shows it, over the film still playing here. While the screen is asked, it counts down what
 * is left of castTakenWithinMs from when it was asked, with Cancel; unanswered or refused, it says so,
 * with Try again and Pick another, which open the session sheet at Playing on (D752 §4). Cancel, the screen's no and the 30 s each
 * leave the film playing here where it is: the store keeps its round and its place (outputAfter).
 */

import { useState, type JSX, type ReactNode } from "react";

import { HandOverCard } from "./player-hand-over-code.tsx";
import { useHandOverPhase } from "./player-hand-over-phase.ts";
import { openSessionSheet } from "./session-panel-open.ts";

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
 * card away and open the session sheet at Playing on, the one place a screen is chosen (D752 §4),
 * the film as it plays here. It decides with the player's own code, the card alone loading after
 * it (player-hand-over-code.tsx): decided behind the import, otherwise was drawn twice, once while
 * the code came and again after, and the phone's pad drawn first was swapped for a second, a press on
 * the first lost (play-castee-pad.test.tsx).
 */
export function PlayerHandOver(props: {
  readonly shows: HandOverPhasesShown;
  readonly otherwise?: ReactNode;
}): JSX.Element | null {
  const { shows, otherwise = null } = props;
  const [putAwayCastId, setPutAwayCastId] = useState<number | undefined>(undefined);
  const shown = useHandOverPhase();
  if (
    shown === undefined ||
    shown.castId === putAwayCastId ||
    (shows !== "every" && (shown.phase.phase === "waiting") !== (shows === "waiting"))
  ) {
    return <>{otherwise}</>;
  }
  const pick = (): void => {
    setPutAwayCastId(shown.castId);
    openSessionSheet("playingOn");
  };
  return (
    <HandOverCard
      key={shown.castId}
      castId={shown.castId}
      phase={shown.phase}
      onPick={pick}
      whileLoading={otherwise}
    />
  );
}
