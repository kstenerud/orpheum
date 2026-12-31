// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-guest-tracks.tsx, kept apart from its view so that another view layer can take them (D895). */

import { ladderAudioRenditionIndex, soundChoiceCause } from "@orpheum/player";
import { hasACentre } from "./ladder-sound.ts";
import { useOwnChoice } from "./sound-hooks.ts";
import type { GuestSoundOf } from "./together-sound.ts";
import type { PlaybackDecision } from "./watching.ts";
import type { FilmParts } from "./film-parts.ts";
import type { OwnChoiceState } from "./own-sound-keeping.ts";

/** The guest's dialogue boost: its switch where it is offered, and whether the guest left it on. */
export interface GuestsBoost {
  /** The switch, undefined where the track playing has nothing to boost. */
  readonly offered: OwnChoiceState | undefined;
  /**
   * Whether the guest left the boost on, kept while the switch is hidden, so a track chosen plays its
   * boosted mix where it has one (the owner, 2026-12-31).
   */
  readonly isOn: boolean;
}

/**
 * The guest's dialogue boost, as a person's own film offers it (LadderTracks, OwnFileTracks): on the
 * ladder where the track playing has a boosted mix, switched in place; over the film's own sound
 * where it has a centre to raise, starting off, and turned on, its session asking for the film again
 * (chooseSound). Offered only where the track playing has one, the guest's choice kept across one
 * that has none.
 */
export function useGuestsBoost(
  decision: PlaybackDecision,
  ladder: FilmParts["ladder"],
  sound: GuestSoundOf,
): GuestsBoost {
  const playing = ladder?.sound;
  const isOffered =
    ladder === undefined
      ? hasACentre(decision)
      : playing !== undefined &&
        ladderAudioRenditionIndex(decision.tracks, { ...playing, isBoosted: true }) !== undefined;
  const boost = useOwnChoice("isDialogueBoostOn", {
    isInitiallyOn: ladder === undefined ? false : decision.preferences.isDialogueBoostOn,
    onSwitched: (isOn) => {
      if (ladder !== undefined && playing !== undefined) {
        const boosted = { audioTrackIndex: playing.audioTrackIndex, isBoosted: isOn };
        ladder.playSound(boosted, soundChoiceCause(boosted));
      }
    },
    // Its session asks for the film again where its playback has no boosted mix (chooseSound).
    onKept: (isOn) => {
      sound.onKept({ kind: "boost", isOn });
    },
    keep: (isOn) => sound.keeper.keep({ isDialogueBoostOn: isOn }),
    isOffered,
  });
  return { offered: isOffered ? boost : undefined, isOn: boost.isOn };
}
