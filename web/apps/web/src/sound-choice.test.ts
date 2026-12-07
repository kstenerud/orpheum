// SPDX-License-Identifier: MPL-2.0

import { readFileSync } from "node:fs";
import path from "node:path";

import type { SoundChoiceCause } from "@orpheum/player";
import type { SoundChoice } from "@orpheum/sdk";
import { describe, expect, it } from "vitest";

import {
  chooseSoundInPlace,
  ladderAudioRenditionIndex,
  ladderStartingAudio,
  playTrackChosen,
  soundChoiceCause,
} from "./ladder-sound.ts";
import type { PlayingSound } from "./tracks-note.tsx";
import type { PlaybackDecision } from "./watching.ts";

/**
 * web/packages/player/testdata/sound-choice.json: which ladder sound plays for a decision and a
 * choice, which the cast receiver's tests hold its sound panel to as well.
 */
interface SoundChoiceVectors {
  readonly audioTracks: readonly { readonly audioTrackIndex: number; readonly streamId: number }[];
  readonly sounds: readonly {
    readonly audioTrackIndex: number;
    readonly isBoosted: boolean;
    readonly isOriginal: boolean;
  }[];
  readonly starts: readonly {
    readonly name: string;
    readonly playing: PlayingSound;
    readonly startsOn: number | null;
  }[];
  readonly choices: readonly {
    readonly name: string;
    readonly playing: PlayingSound;
    readonly canSwitchSoundInPlace: boolean;
    readonly choice: SoundChoice;
    readonly switches: readonly { readonly rendition: number; readonly cause: string }[];
  }[];
}

const shared = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../packages/player/testdata/sound-choice.json"),
    "utf8",
  ),
) as SoundChoiceVectors;

/** The shared film's ladder, as the core names its tracks. */
const tracks = {
  sounds: shared.sounds.map((sound) => ({
    ...sound,
    codec: "aac",
    channelCount: 2,
    kbps: 96,
    stream: "sound",
    carriedGainDb: 0,
    levelling: { isMeasured: false, gainDb: 0 },
  })),
} as unknown as PlaybackDecision["tracks"];

/**
 * Carries choice out over a playback that switches in place or not, as the Play page's menus do
 * (the Audio menu's track by playTrackChosen, the boost by its sound); what it switched to.
 */
function switchedBy(
  choice: SoundChoice,
  playing: PlayingSound,
  canSwitchSoundInPlace: boolean,
): { rendition: number; cause: string }[] {
  const switched: { rendition: number; cause: string }[] = [];
  const playback = {
    canSwitchSoundInPlace,
    setAudioRendition: (rendition: number, cause: SoundChoiceCause) => {
      switched.push({ rendition, cause });
    },
  };
  const playSound = (sound: PlayingSound, cause: SoundChoiceCause): boolean =>
    chooseSoundInPlace(playback, ladderAudioRenditionIndex(tracks, sound), {
      cause,
      heard: () => undefined,
    });
  if (choice.kind === "audioTrack") {
    const track = shared.audioTracks.find((each) => each.streamId === choice.streamId);
    playTrackChosen(
      { audioTrackIndex: track?.audioTrackIndex ?? -1, isBoostOn: playing.isBoosted, tracks },
      { playSound, askAgain: () => undefined },
    );
  } else if (choice.kind === "boost") {
    const boosted = { audioTrackIndex: playing.audioTrackIndex, isBoosted: choice.isOn };
    playSound(boosted, soundChoiceCause(boosted));
  }
  return switched;
}

describe("the sound the web's player plays, held to the vectors the cast receiver's is (sound-choice.json)", () => {
  it.each(shared.starts)("starts: $name", ({ playing, startsOn }) => {
    expect(ladderStartingAudio(tracks, playing) ?? null).toBe(startsOn);
  });

  it.each(shared.choices)(
    "switches: $name",
    ({ playing, canSwitchSoundInPlace, choice, switches }) => {
      expect(switchedBy(choice, playing, canSwitchSoundInPlace)).toEqual(switches);
    },
  );
});
