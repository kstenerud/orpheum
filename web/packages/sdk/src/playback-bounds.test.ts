// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { subtitleKeyMost, wirePicture } from "./playback-picture.ts";
import { qualitySwitchedTextMost } from "./together-player-events.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The server's bounds, internal/core/together/testdata/text-bounds.json, as its own test reads them. */
interface TextBounds {
  readonly letters: readonly string[];
  readonly diagnosisTextMost: number;
  readonly subtitleKeyMost: number;
}

const bounds = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/together/testdata/text-bounds.json", import.meta.url),
    "utf8",
  ),
) as TextBounds;

// A playback says no list of tracks: the core sends those, cut to its own bounds (D905 §1).
describe("a playback sent within the server's bounds", () => {
  it("cuts to the bounds the server holds it to, by the file both read", () => {
    expect({ diagnosisTextMost: qualitySwitchedTextMost, subtitleKeyMost }).toEqual({
      diagnosisTextMost: bounds.diagnosisTextMost,
      subtitleKeyMost: bounds.subtitleKeyMost,
    });
  });

  it("leaves out a subtitle key past its bound", () => {
    expect(bounds.letters.length).toBeGreaterThan(0);
    for (const letter of bounds.letters) {
      const sent = wirePicture({
        subtitleKey: letter.repeat(subtitleKeyMost + 1),
        canPlayOriginal: false,
      });
      expect(sent.subtitleKey, letter).toBeUndefined();
    }
  });
});
