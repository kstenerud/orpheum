// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, placedLineIn, type CaptionLook } from "./page-caption.ts";
import type { LineTurn } from "./line-turn.ts";
import { simpleLineKey, type SimpleLine } from "./subtitle-styling.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/** A video on the page. */
function videoOnPage(): HTMLVideoElement {
  const video = document.createElement("video");
  document.body.append(video);
  // At 1 s, where the test's cues are due (D708).
  Object.defineProperty(video, "currentTime", { value: 1, configurable: true });
  return video;
}

/**
 * A hidden text track whose active cues the test sets, its list of cues those, telling each change as
 * the browser does.
 */
function trackOf(): EventTarget & {
  activeCues: object[] | null;
  cues: object[] | null;
  set: (cues: object[]) => void;
} {
  const track = Object.assign(new EventTarget(), {
    activeCues: null as object[] | null,
    cues: null as object[] | null,
    set: (cues: object[]) => {
      track.activeCues = cues;
      track.cues = cues;
      track.dispatchEvent(new Event("cuechange"));
    },
  });
  return track;
}

/** A cue as a <track> loads it, 1.5 s long: its words parsed by the browser, its text and times. */
function timedCueOf(text: string): object {
  return {
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append(text);
      return parts;
    },
    text,
    startTime: 1,
    endTime: 2.5,
  };
}

/** The test's caption drawn Simple, each named line drawn so. */
function simplyDrawn(lines: Record<string, SimpleLine>): CaptionLook {
  return {
    className: "test-caption",
    simple: new Map(
      Object.entries(lines).map(([words, line]) => [simpleLineKey(150, words), line]),
    ),
  };
}

/** A line placed at a share of the picture, by an alignment's point. */
function placedAt(x: number, y: number, alignment = 2): SimpleLine {
  return { kind: "drawn", at: { x, y, alignment }, shown: undefined };
}

/** A line placed at a share of the picture by its top left, turned by turn. */
function turnedAt(x: number, y: number, turn: LineTurn): SimpleLine {
  return { kind: "drawn", at: { x, y, alignment: 7 }, shown: undefined, turn };
}

/** The placed lines beside video. */
function placedBeside(video: HTMLVideoElement): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".test-caption--placed")].filter(
    (line) => line.parentElement === video.parentElement,
  );
}

/** The first line of the foot caption beside video. */
function footLineBeside(video: HTMLVideoElement): HTMLElement | undefined {
  const line = video.nextElementSibling?.firstElementChild;
  return line instanceof HTMLElement ? line : undefined;
}

describe("how Simple turns a line about the screen's axis", () => {
  const shown = { left: 100, top: 50, width: 800, height: 450 };
  /** A line drawn at the foot otherwise than plain, so Simple lists it. */
  const atFoot: SimpleLine = { kind: "drawn", at: undefined, shown: undefined };
  /** A video on the page whose box and picture are both 1000 by 500. */
  const sizedVideoOnPage = (): HTMLVideoElement => {
    const video = videoOnPage();
    for (const [name, value] of Object.entries({
      clientWidth: 1000,
      clientHeight: 500,
      videoWidth: 1000,
      videoHeight: 500,
    })) {
      Object.defineProperty(video, name, { value });
    }
    return video;
  };

  it("turns a placed line about its own point: the move first, then the turn about the element's corner", () => {
    expect(
      placedLineIn(shown, { x: 0.5, y: 0.2, alignment: 2 }, { degrees: 90, pivot: undefined }),
    ).toEqual({
      left: 500,
      top: 140,
      transform: "rotate(-90deg) translate(-50%, -100%)",
      transformOrigin: "0px 0px",
    });
  });

  it("turns a placed line about its \\org, from the element's corner, clockwise for a negative angle", () => {
    expect(
      placedLineIn(
        shown,
        { x: 0.5, y: 0.2, alignment: 7 },
        { degrees: -30, pivot: { x: 0.25, y: 0.4 } },
      ),
    ).toEqual({
      left: 500,
      top: 140,
      transform: "rotate(30deg) translate(0%, 0%)",
      transformOrigin: "-200px 90px",
    });
  });

  it("leaves a level line's transform the move alone, with no origin of its own", () => {
    expect(placedLineIn(shown, { x: 0.5, y: 0.2, alignment: 2 })).toEqual({
      left: 500,
      top: 140,
      transform: "translate(-50%, -100%)",
    });
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      simplyDrawn({ "A sign": placedAt(0.5, 0.5), "Some words": atFoot }),
    );
    track.set([timedCueOf("A sign"), timedCueOf("Some words")]);
    const [placed] = placedBeside(video);
    expect(placed?.style.transform).toBe("translate(-50%, -100%)");
    expect(placed?.style.transformOrigin).toBe("");
    expect(footLineBeside(video)?.style.transform).toBe("");
  });

  it("draws a turned placed line and a turned line at the foot turned, once, as they are drawn", () => {
    const video = sizedVideoOnPage();
    const track = trackOf();
    const turn = { degrees: 90, pivot: undefined };
    drawPageCaption(
      video,
      track,
      simplyDrawn({
        "A sign": turnedAt(0.5, 0.5, turn),
        "Some words": {
          kind: "drawn",
          at: undefined,
          shown: undefined,
          turn: { degrees: 10, pivot: undefined },
        },
      }),
    );
    track.set([timedCueOf("A sign"), timedCueOf("Some words")]);
    const [placed] = placedBeside(video);
    expect(placed?.style.transform).toBe("rotate(-90deg) translate(0%, 0%)");
    expect(placed?.style.transformOrigin).toBe("0px 0px");
    expect(footLineBeside(video)?.style.transform).toBe("rotate(-10deg)");
    expect(footLineBeside(video)?.style.transformOrigin).toBe("50% 100%");
  });

  it("keeps a turned line on the picture by the box it takes turned, not its level one", () => {
    const video = sizedVideoOnPage();
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    const track = trackOf();
    // Its top left corner at 980 across: level, 200 px wide, it would move 180 px left; turned a
    // quarter counter-clockwise it runs up from there, 40 px wide, and moves 20 px.
    drawPageCaption(
      video,
      track,
      simplyDrawn({
        "A sign": turnedAt(0.98, 0.5, { degrees: 90, pivot: undefined }),
      }),
    );
    track.set([timedCueOf("A sign")]);
    const [placed] = placedBeside(video);
    vi.restoreAllMocks();
    expect(Number.parseFloat(placed?.style.left ?? "")).toBeCloseTo(960);
    expect(Number.parseFloat(placed?.style.top ?? "")).toBeCloseTo(250);
  });
});
