// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import type { SoundChoiceCause } from "./hls.ts";
import {
  chooseSoundInPlace,
  ladderAudioRenditionIndex,
  ladderStartingAudio,
  playTrackChosen,
  soundChoiceCause,
  type DecidedTracks,
  type PlayingSound,
} from "./ladder-sound.ts";

type Tracks = NonNullable<DecidedTracks>;
type Sound = NonNullable<Tracks["sounds"]>[number];

/** One of a ladder's sounds, made from the file's sound, at 128 kb/s, unlevelled. */
function converted(audioTrackIndex: number, isBoosted: boolean): Sound {
  return {
    audioTrackIndex,
    isBoosted,
    codec: "aac",
    channelCount: 2,
    kbps: 128,
    isOriginal: false,
    stream: "",
    levelling: { isMeasured: false, gainDb: 0 },
    carriedGainDb: 0,
  };
}

/** A film's tracks: its picture, the sounds given, and the file's own two audio tracks. */
function tracksOf(sounds: readonly Sound[]): Tracks {
  return {
    pictures: [{ codec: "h264", width: 1920, height: 1080, kbps: 2400, isOriginal: true }],
    sounds: [...sounds],
    filePicture: { codec: "h264", width: 1920, height: 1080 },
    fileSounds: [
      { audioTrackIndex: 0, codec: "eac3", channelCount: 6 },
      { audioTrackIndex: 1, codec: "aac", channelCount: 2 },
    ],
  };
}

/** A film's ladder: an English track's standard mix and boosted one, and a French track's standard mix. */
function ladderTracks(): Tracks {
  return tracksOf([converted(0, false), converted(0, true), converted(1, false)]);
}

describe("a ladder's sound", () => {
  it("plays a ladder's sound by its place among the ladder's sounds, each track's standard mix then its boosted one", () => {
    const tracks = ladderTracks();
    expect(ladderAudioRenditionIndex(tracks, { audioTrackIndex: 0, isBoosted: true })).toBe(1);
    expect(ladderAudioRenditionIndex(tracks, { audioTrackIndex: 0, isBoosted: false })).toBe(0);
    expect(ladderAudioRenditionIndex(tracks, { audioTrackIndex: 1, isBoosted: false })).toBe(2);
    // French has no centre to raise, and the file's own sounds are no ladder's.
    expect(ladderAudioRenditionIndex(tracks, { audioTrackIndex: 1, isBoosted: true })).toBe(
      undefined,
    );
    const original = tracksOf([{ ...converted(0, false), isOriginal: true }]);
    expect(ladderAudioRenditionIndex(original, { audioTrackIndex: 0, isBoosted: false })).toBe(
      undefined,
    );
    // It starts boosted as the person left the boost, else on its playlist's default.
    expect(ladderStartingAudio(tracks, { audioTrackIndex: 0, isBoosted: true })).toBe(1);
    expect(ladderStartingAudio(tracks, { audioTrackIndex: 0, isBoosted: false })).toBe(undefined);
    expect(ladderStartingAudio(tracks, { audioTrackIndex: 1, isBoosted: true })).toBe(undefined);
  });

  it("tells its player a sound chosen in place as the boost turned on or off, which its note says", () => {
    expect(soundChoiceCause({ audioTrackIndex: 0, isBoosted: true })).toBe("boostOn");
    expect(soundChoiceCause({ audioTrackIndex: 0, isBoosted: false })).toBe("boostOff");
  });
});

describe("another audio track chosen on a film's ladder (audio-switch-and-retiming-2026-11-01.md §1.2)", () => {
  /** What playTrackChosen did: the sounds it played in place, with why, and whether it asked again. */
  function chosenWith(isInPlace: boolean): {
    readonly played: { sound: PlayingSound; cause: SoundChoiceCause }[];
    readonly asked: string[];
    readonly ways: Parameters<typeof playTrackChosen>[1];
  } {
    const played: { sound: PlayingSound; cause: SoundChoiceCause }[] = [];
    const asked: string[] = [];
    return {
      played,
      asked,
      ways: {
        playSound: (sound, cause) => {
          played.push({ sound, cause });
          return isInPlace;
        },
        askAgain: () => asked.push("again"),
      },
    };
  }

  it("is switched in place the boost's way, never asking for the film again, so no one's player reloads", () => {
    const { played, asked, ways } = chosenWith(true);
    playTrackChosen({ audioTrackIndex: 1, isBoostOn: false, tracks: ladderTracks() }, ways);
    expect(played).toEqual([
      { sound: { audioTrackIndex: 1, isBoosted: false }, cause: "trackChosen" },
    ]);
    expect(asked).toEqual([]);
  });

  it("tells its player who asked for the track, for its note (D903 §3)", () => {
    const asked: (string | undefined)[] = [];
    const ways = {
      playSound: (_sound: PlayingSound, _cause: SoundChoiceCause, askedBy?: string) => {
        asked.push(askedBy);
        return true;
      },
      askAgain: () => undefined,
    };
    playTrackChosen(
      { audioTrackIndex: 1, isBoostOn: false, tracks: ladderTracks(), askedBy: "menu" },
      ways,
    );
    const choices: (string | undefined)[] = [];
    const playback = {
      canSwitchSoundInPlace: true,
      setAudioRendition: (
        _index: number,
        _cause: SoundChoiceCause,
        how?: { readonly askedBy?: string | undefined },
      ) => {
        choices.push(how?.askedBy);
      },
    };
    chooseSoundInPlace(playback, 2, {
      cause: "trackChosen",
      heard: () => undefined,
      askedBy: "remote",
    });
    expect(asked).toEqual(["menu"]);
    expect(choices).toEqual(["remote"]);
  });

  it("plays the boosted mix where the person left the boost on and the track has one, the standard mix where it has none", () => {
    const { played, ways } = chosenWith(true);
    playTrackChosen({ audioTrackIndex: 0, isBoostOn: true, tracks: ladderTracks() }, ways);
    playTrackChosen({ audioTrackIndex: 1, isBoostOn: true, tracks: ladderTracks() }, ways);
    expect(played.map((each) => each.sound)).toEqual([
      { audioTrackIndex: 0, isBoosted: true },
      { audioTrackIndex: 1, isBoosted: false },
    ]);
  });

  it("asks for the film again where its player cannot switch in place: the element's own HLS, a ladder a stalled player moved to", () => {
    const { asked, ways } = chosenWith(false);
    playTrackChosen({ audioTrackIndex: 1, isBoostOn: false, tracks: ladderTracks() }, ways);
    expect(asked).toEqual(["again"]);
    const none = chosenWith(true);
    playTrackChosen(
      { audioTrackIndex: 1, isBoostOn: false, tracks: ladderTracks() },
      { ...none.ways, playSound: undefined },
    );
    expect(none.asked).toEqual(["again"]);
  });
});

describe("a sound switched to in place (audio-switch-and-retiming-2026-11-01.md §1.2, §1.5 Q4)", () => {
  it("changes when the new sound is heard, never as it is chosen, so the old sound never plays at the new one's gain", () => {
    let onHeard: (() => void) | undefined;
    const choices: { index: number; cause: SoundChoiceCause }[] = [];
    const playback = {
      canSwitchSoundInPlace: true,
      setAudioRendition: (
        index: number,
        cause: SoundChoiceCause,
        how?: { readonly onHeard?: (() => void) | undefined },
      ) => {
        choices.push({ index, cause });
        onHeard = how?.onHeard;
      },
    };
    const heard: string[] = [];
    const isInPlace = chooseSoundInPlace(playback, 2, {
      cause: "trackChosen",
      heard: () => heard.push("French"),
    });
    expect(isInPlace).toBe(true);
    expect(choices).toEqual([{ index: 2, cause: "trackChosen" }]);
    expect(heard).toEqual([]);
    onHeard?.();
    expect(heard).toEqual(["French"]);
  });

  it("chooses nothing where the player cannot switch in place, or the ladder names no such sound", () => {
    const choices: number[] = [];
    const native = {
      canSwitchSoundInPlace: false,
      setAudioRendition: (index: number) => choices.push(index),
    };
    const choice = { cause: "trackChosen" as const, heard: () => undefined };
    expect(chooseSoundInPlace(native, 2, choice)).toBe(false);
    expect(chooseSoundInPlace({ ...native, canSwitchSoundInPlace: true }, undefined, choice)).toBe(
      false,
    );
    expect(chooseSoundInPlace(undefined, 2, choice)).toBe(false);
    expect(choices).toEqual([]);
  });
});
