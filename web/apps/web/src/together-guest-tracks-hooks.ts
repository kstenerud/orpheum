// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-guest-tracks.tsx, kept apart from its view so that another view layer can take them (D895). */

import { ladderAudioRenditionIndex, soundChoiceCause } from "@orpheum/player";
import { hasACentre } from "./ladder-sound.ts";
import { useOwnChoice } from "./sound-hooks.ts";
import type { GuestSoundOf } from "./together-sound.ts";
import type { PlaybackDecision } from "./watching.ts";
import type { FilmParts } from "./film-parts.ts";
import type { OwnChoiceState } from "./own-sound-keeping.ts";

/**
 * The guest's dialogue boost, as a person's own film offers it (LadderTracks, OwnFileTracks): on the
 * ladder where the track playing has a boosted mix, switched in place; over the film's own sound
 * where it has a centre to raise, starting off, and turned on, its session asking for the film again
 * (chooseSound). Undefined where it is not offered.
 */
export function useGuestsBoost(
  decision: PlaybackDecision,
  ladder: FilmParts["ladder"],
  sound: GuestSoundOf,
): OwnChoiceState | undefined {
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
  return isOffered ? boost : undefined;
}
