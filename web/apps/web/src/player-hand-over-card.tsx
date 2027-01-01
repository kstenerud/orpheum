// SPDX-License-Identifier: MPL-2.0

/*
 * The hand-over's card as the player draws it (player-hand-over.tsx, through player-hand-over-code.tsx,
 * which loads it after the player's own script): the note, Cancel's end of the cast, and Try again
 * and Pick another.
 */

import type { JSX } from "react";

import { CastHandOverNote } from "./cast-hand-over-note.tsx";
import type { HandOverPhase } from "./player-hand-over-phase.ts";
import { useCastEnding } from "./cast-ending.ts";
import { cancelHandOver } from "./session-store.ts";

/**
 * The card of the hand-over of castId at phase: Cancel stops the cast (D446 §1), and the hand-over
 * with it; Try again and Pick another are onPick.
 */
export function HandOverCard(props: {
  readonly castId: number;
  readonly phase: HandOverPhase;
  readonly onPick: () => void;
}): JSX.Element {
  const { castId, onPick } = props;
  const { end } = useCastEnding(castId, "stopped");
  return (
    <CastHandOverNote
      state={props.phase}
      onCancel={() => {
        cancelHandOver(castId);
        end();
      }}
      onTryAgain={onPick}
      onPickAnother={onPick}
    />
  );
}
