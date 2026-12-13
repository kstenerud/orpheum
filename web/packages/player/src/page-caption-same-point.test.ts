// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineKey, type SimpleLine } from "./subtitle-styling.ts";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** A video on the page whose box and picture are both 1000 by 500. */
function sizedVideoOnPage(): HTMLVideoElement {
  const video = document.createElement("video");
  document.body.append(video);
  for (const [name, value] of Object.entries({
    clientWidth: 1000,
    clientHeight: 500,
    videoWidth: 1000,
    videoHeight: 500,
  })) {
    Object.defineProperty(video, name, { value });
  }
  return video;
}

/** A cue seconds long as a <track> loads it. */
function cueOf(text: string, seconds: number): object {
  return {
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append(text);
      return parts;
    },
    text,
    startTime: 1,
    endTime: 1 + seconds,
  };
}

/** A line of the test: its words, its length in seconds, and how Simple draws it. */
type TestLine = readonly [words: string, seconds: number, line: SimpleLine];

/** A line placed by its top left at a share of the picture. */
function placedAt(x: number, y: number): SimpleLine {
  return { kind: "drawn", at: { x, y, alignment: 7 }, shown: undefined };
}

/** The tops, in px, of the placed lines Simple draws for lines, each 200 by 40 px. */
function topsOf(lines: readonly TestLine[]): number[] {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  const video = sizedVideoOnPage();
  const look: CaptionLook = {
    className: "test-caption",
    simple: new Map(
      lines.map(([words, seconds, line]) => [simpleLineKey(seconds * 100, words), line]),
    ),
  };
  const track = Object.assign(new EventTarget(), {
    activeCues: null as object[] | null,
    cues: null as object[] | null,
  });
  // The video stands at the lines' start, 1 s, where they are due (D708).
  Object.defineProperty(video, "currentTime", { value: 1, configurable: true });
  drawPageCaption(video, track, look);
  track.activeCues = lines.map(([words, seconds]) => cueOf(words, seconds));
  track.cues = track.activeCues;
  track.dispatchEvent(new Event("cuechange"));
  return [...document.querySelectorAll<HTMLElement>(".test-caption--placed")].map((line) =>
    Number.parseFloat(line.style.top),
  );
}

describe("a placed line its file draws again at its point (D691, D700)", () => {
  it("lies over itself, as the line fading in over itself fading out does", () => {
    expect(
      topsOf([
        ["A title", 4, placedAt(0.3, 0.2)],
        ["A title", 2, placedAt(0.3, 0.2)],
      ]),
    ).toStrictEqual([100, 100]);
  });

  it("stands at its point over other words there too, and over itself at another (D700)", () => {
    expect(
      topsOf([
        ["A title", 4, placedAt(0.3, 0.2)],
        ["Other words", 4, placedAt(0.3, 0.2)],
        ["A title", 2, placedAt(0.31, 0.21)],
      ]),
    ).toStrictEqual([100, 100, 105]);
  });
});
