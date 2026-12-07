// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import type { components } from "./gen/api.ts";
import { startingSubtitleKey, subtitleTrackKey, subtitleTrackLabel } from "./subtitle-track.ts";

const words = {
  unknownLanguage: "unknown",
  forced: "forced",
  hearingImpaired: "sdh",
  fetched: "got",
};

function track(
  overrides: Partial<components["schemas"]["SubtitleTrackBody"]>,
): components["schemas"]["SubtitleTrackBody"] {
  return {
    streamId: 5,
    language: "en",
    isDefault: false,
    isForced: false,
    isHearingImpaired: false,
    assUrl: "/5.ass",
    vttUrl: "/5.vtt",
    ...overrides,
  };
}

describe("a subtitle track's key", () => {
  it("names a fetched track before its stream, and none with neither", () => {
    expect(subtitleTrackKey({ streamId: 12 })).toBe("s12");
    expect(subtitleTrackKey({ streamId: 12, fetchedSubtitleId: 3 })).toBe("f3");
    expect(subtitleTrackKey({ streamId: 0, fetchedSubtitleId: 0 })).toBeUndefined();
  });
});

describe("the subtitle track a playback starts showing", () => {
  it("starts with the file's choice only when it names one of the file's tracks", () => {
    const tracks = [track({}), track({ streamId: 7, language: "fr" })];
    expect(
      startingSubtitleKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { streamId: 7 },
        },
        tracks,
      ),
    ).toBe("s7");
    expect(
      startingSubtitleKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { fetchedSubtitleId: 3 },
        },
        [...tracks, track({ streamId: 0, fetchedSubtitleId: 3 })],
      ),
    ).toBe("f3");
    expect(
      startingSubtitleKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { isOff: true },
        },
        tracks,
      ),
    ).toBeUndefined();
    expect(
      startingSubtitleKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { streamId: 99 },
        },
        tracks,
      ),
    ).toBeUndefined();
    expect(
      startingSubtitleKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
        },
        tracks,
      ),
    ).toBeUndefined();
  });
});

describe("a subtitle track's name, in the words it is given", () => {
  it("says its language, title, kind and that it was fetched", () => {
    expect(subtitleTrackLabel(track({}), "en", words)).toBe("English");
    expect(
      subtitleTrackLabel(
        track({ containerTitle: "Signs", isForced: true, isHearingImpaired: true }),
        "en",
        words,
      ),
    ).toBe("English · Signs · forced · sdh");
    expect(subtitleTrackLabel(track({ language: "" }), "en", words)).toBe("unknown");
    expect(
      subtitleTrackLabel(track({ fetchedSubtitleId: 3, releaseName: "Web" }), "en", words),
    ).toBe("English · Web · got");
  });
});
