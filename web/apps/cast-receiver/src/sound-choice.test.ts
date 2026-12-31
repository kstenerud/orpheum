// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";

import type { SwitchesSound } from "@orpheum/player";
import type { SoundChoice } from "@orpheum/sdk/playback-sound";
import { describe, expect, it } from "vitest";

import { ReceiverSoundPanel, type SoundDecision } from "./sound-panel.ts";

/**
 * web/packages/player/testdata/sound-choice.json: which ladder sound plays for a decision and a
 * choice, which the web app's tests hold its sound choice to as well.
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
    readonly playing: Playing;
    readonly startsOn: number | null;
  }[];
  readonly choices: readonly {
    readonly name: string;
    readonly playing: Playing;
    readonly canSwitchSoundInPlace: boolean;
    readonly choice: SoundChoice;
    readonly switches: readonly { readonly rendition: number; readonly cause: string }[];
  }[];
}

/** The sound playing: its track, and whether the boost is on. */
interface Playing {
  readonly audioTrackIndex: number;
  readonly isBoosted: boolean;
}

const shared = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../packages/player/testdata/sound-choice.json"),
    "utf8",
  ),
) as SoundChoiceVectors;

/** The core's decision of the shared film, playing's track its start and its boost the person's. */
function decisionPlaying(playing: Playing): SoundDecision {
  const starting = shared.audioTracks.find(
    (track) => track.audioTrackIndex === playing.audioTrackIndex,
  );
  return {
    audioTracks: shared.audioTracks.map((track) => ({ ...track, language: "en", kind: "plain" })),
    startingAudioStreamId: starting?.streamId,
    preferences: { isDialogueBoostOn: playing.isBoosted },
    tracks: {
      sounds: shared.sounds.map((sound) => ({
        ...sound,
        carriedGainDb: 0,
        levelling: { isMeasured: false, gainDb: 0 },
      })),
    },
  } as unknown as SoundDecision;
}

/** Whether choice is of the audio track playing. */
function isTrackPlaying(playing: Playing, choice: SoundChoice): boolean {
  const track = shared.audioTracks.find(
    (each) => choice.kind === "audioTrack" && each.streamId === choice.streamId,
  );
  return track?.audioTrackIndex === playing.audioTrackIndex;
}

/** A panel on the shared film, none of its Web Audio made. */
function panelOf(playing: Playing): ReceiverSoundPanel {
  return new ReceiverSoundPanel(
    decisionPlaying(playing),
    { video: document.createElement("video"), note: () => undefined },
    { gainOf: () => ({ setDb: () => undefined }), offsetOf: () => ({ setMs: () => undefined }) },
  );
}

describe("the sound a Chromecast plays, held to the vectors the web app's are (sound-choice.json)", () => {
  it.each(shared.starts)("starts: $name", ({ playing, startsOn }) => {
    expect(panelOf(playing).startingSound().startAudioRenditionIndex ?? null).toBe(startsOn);
  });

  it.each(shared.choices)(
    "switches: $name",
    ({ playing, canSwitchSoundInPlace, choice, switches }) => {
      const panel = panelOf(playing);
      const switched: { rendition: number; cause: string }[] = [];
      const playback: SwitchesSound = {
        canSwitchSoundInPlace,
        setAudioRendition: (rendition, cause) => switched.push({ rendition, cause }),
      };
      panel.plays(playback);
      panel.choose(choice);
      // The vectors say what a track chosen plays (playTrackChosen); the panel switches nothing for
      // the track playing chosen again, its remote sending every press (D903 §3, D905 §6).
      expect(switched).toEqual(isTrackPlaying(playing, choice) ? [] : switches);
    },
  );
});
