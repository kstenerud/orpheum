// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { charactersIn } from "./characters.ts";
import {
  pictureSubtitlesMost,
  subtitleKeyMost,
  subtitleLabelMost,
  wirePicture,
} from "./playback-picture.ts";
import {
  soundLanguageMost,
  soundTrackTitleMost,
  soundTracksMost,
  wireSound,
  type SoundTrack,
} from "./playback-sound.ts";
import { qualitySwitchedTextMost } from "./together-player-events.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The server's bounds, internal/core/together/testdata/text-bounds.json, as its own test reads them. */
interface TextBounds {
  readonly letters: readonly string[];
  readonly diagnosisTextMost: number;
  readonly soundTracksMost: number;
  readonly soundLanguageMost: number;
  readonly soundTrackTitleMost: number;
  readonly pictureSubtitlesMost: number;
  readonly subtitleKeyMost: number;
  readonly subtitleLabelMost: number;
}

const bounds = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/together/testdata/text-bounds.json", import.meta.url),
    "utf8",
  ),
) as TextBounds;

/** A track of the film's whose language and title are letter so many times past their bounds. */
function trackPast(streamId: number, letter: string): SoundTrack {
  return {
    streamId,
    language: letter.repeat(soundLanguageMost + 1),
    containerTitle: letter.repeat(soundTrackTitleMost + 1),
    kind: "plain",
  };
}

describe("a playback sent within the server's bounds", () => {
  it("cuts to the bounds the server holds it to, by the file both read", () => {
    expect({
      diagnosisTextMost: qualitySwitchedTextMost,
      soundTracksMost,
      soundLanguageMost,
      soundTrackTitleMost,
      pictureSubtitlesMost,
      subtitleKeyMost,
      subtitleLabelMost,
    }).toEqual({
      diagnosisTextMost: bounds.diagnosisTextMost,
      soundTracksMost: bounds.soundTracksMost,
      soundLanguageMost: bounds.soundLanguageMost,
      soundTrackTitleMost: bounds.soundTrackTitleMost,
      pictureSubtitlesMost: bounds.pictureSubtitlesMost,
      subtitleKeyMost: bounds.subtitleKeyMost,
      subtitleLabelMost: bounds.subtitleLabelMost,
    });
  });

  it("keeps a film's first tracks and cuts each long title by characters, never inside one", () => {
    expect(bounds.letters.length).toBeGreaterThan(0);
    for (const letter of bounds.letters) {
      const tracks = Array.from({ length: soundTracksMost + 1 }, (_, index) =>
        trackPast(index, letter),
      );
      const sent = wireSound({ isLevellingOn: false, audioTracks: tracks });
      expect(
        sent.audioTracks.map((each) => each.streamId),
        letter,
      ).toEqual(tracks.slice(0, soundTracksMost).map((each) => each.streamId));
      expect(sent.audioTracks[0]?.containerTitle, letter).toBe(letter.repeat(soundTrackTitleMost));
      expect(sent.audioTracks[0]?.language, letter).toBe(letter.repeat(soundLanguageMost));
    }
  });

  it("keeps a film's first subtitles, cuts each long name, and leaves out a key past its bound", () => {
    for (const letter of bounds.letters) {
      const long = { key: letter.repeat(subtitleKeyMost + 1), label: "Long key" };
      const subtitles = Array.from({ length: pictureSubtitlesMost + 1 }, (_, index) => ({
        key: `s${String(index)}`,
        label: letter.repeat(subtitleLabelMost + 1),
      }));
      const sent = wirePicture({
        subtitleKey: long.key,
        subtitles: [long, ...subtitles],
        canPlayOriginal: false,
      });
      expect(sent.subtitleKey, letter).toBeUndefined();
      expect(
        sent.subtitles.map((each) => each.key),
        letter,
      ).toEqual(subtitles.slice(0, pictureSubtitlesMost).map((each) => each.key));
      expect(charactersIn(sent.subtitles[0]?.label ?? ""), letter).toBe(subtitleLabelMost);
      expect(sent.subtitles[0]?.label, letter).toBe(letter.repeat(subtitleLabelMost));
    }
  });
});
