// SPDX-License-Identifier: MPL-2.0

/**
 * The film's level and mute on a cast's receiver as the remote's film slider works them (D440 §2,
 * §5): as the receiver said them, and as moved here until it says them again (cast-remote-choices.tsx
 * draws the slider).
 */

import type { SoundChannel } from "@orpheum/sdk/playback-sound";
import type { CarriesSoundChoices } from "@orpheum/sdk/together-connection-abilities";
import { useEffect, useRef, useState } from "react";
import type { PlayerSound } from "./playback-target.ts";

/**
 * How long a choice made here is shown with no word from the receiver: then the remote shows, and
 * steps from, what the receiver last said, so a choice it never carries out is not held for ever
 * (D819 §1; the TCL's, muted, stuck at Volume down). Long enough for a receiver on a slow network to
 * answer a press. A justified constant.
 */
export const unansweredChoiceMs = 3000;

/** A channel as chosen on the remote (next), and as the receiver said it when it was (said). */
interface ChosenChannel {
  readonly said: SoundChannel;
  readonly next: SoundChannel;
}

/**
 * The film's level and mute on the receiver (D440 §2, §5), as 🔊's film slider works them: its
 * channel there, apart from the TV's own volume, lasting for the session, not saved. As the receiver
 * said them, and as moved here until it says them again; each move sent to the receiver, which
 * carries it out. Undefined while the receiver says no film channel (film).
 */
export function useReceiverFilmSound(
  film: SoundChannel | undefined,
  connection: CarriesSoundChoices | undefined,
): PlayerSound | undefined {
  // What was chosen here, with what the receiver said when it was: shown until the receiver says
  // anything else, or for unansweredChoiceMs after the last move if it says nothing. The ref is read by a move made in the same press as another (a drag up from
  // muted sets the level, then sound on), before the render that shows the first; it ends with the
  // choice.
  const [chosen, setChosen] = useState<ChosenChannel>();
  const chosenRef = useRef<ChosenChannel | undefined>(undefined);
  useEffect(() => {
    if (chosen === undefined) {
      chosenRef.current = undefined;
      return undefined;
    }
    const unanswered = setTimeout(() => {
      setChosen(undefined);
    }, unansweredChoiceMs);
    return () => {
      clearTimeout(unanswered);
    };
  }, [chosen]);
  if (film === undefined || connection === undefined) {
    return undefined;
  }
  const isStill = (made: ChosenChannel | undefined): made is ChosenChannel =>
    made?.said.level === film.level && made.said.isMuted === film.isMuted;
  if (chosen !== undefined && !isStill(chosen)) {
    // The receiver has said something else: the choice is over, and is not shown again when the
    // receiver comes back to what it said then (its TV's own remote putting the volume back).
    setChosen(undefined);
  }
  const shown = isStill(chosen) ? chosen.next : film;
  const choose = (change: Partial<Pick<SoundChannel, "level" | "isMuted">>): void => {
    const latest = chosenRef.current;
    const next = { ...(isStill(latest) ? latest.next : film), ...change };
    const made = { said: film, next };
    chosenRef.current = made;
    setChosen(made);
    connection.chooseSound({ kind: "channel", ...next });
  };
  return {
    volume: shown.level,
    isMuted: shown.isMuted,
    canSetVolume: true,
    setVolume: (level) => {
      choose({ level });
    },
    setMuted: (isMuted) => {
      choose({ isMuted });
    },
  };
}
