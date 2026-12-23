// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  captionPlaceIn,
  drawPageCaption,
  pictureIn,
  movedOntoPicture,
  placedLineIn,
  type CaptionLook,
} from "./page-caption.ts";
import { simpleLineKey, type SimpleLine } from "./subtitle-styling.ts";
import { fakeClock } from "./test-caption.ts";

describe("the picture in a video's box (D612)", () => {
  it("stands a wide picture in the middle of a tall box, black above and below it", () => {
    // A phone held upright: a box 400 x 800, a 16:9 picture.
    expect(pictureIn({ width: 400, height: 800 }, { width: 1920, height: 1080 })).toEqual({
      left: 0,
      top: 287.5,
      width: 400,
      height: 225,
    });
  });

  it("stands a narrow picture in the middle of a wide box, black beside it", () => {
    expect(pictureIn({ width: 1600, height: 900 }, { width: 1440, height: 1080 })).toEqual({
      left: 200,
      top: 0,
      width: 1200,
      height: 900,
    });
  });

  it("is the whole box while the picture's size is not known", () => {
    expect(pictureIn({ width: 640, height: 360 }, { width: 0, height: 0 })).toEqual({
      left: 0,
      top: 0,
      width: 640,
      height: 360,
    });
  });
});

describe("where the page's caption stands (D612)", () => {
  it("stands on the picture, a twentieth of its height above its bottom, on a phone held upright", () => {
    const place = captionPlaceIn({ width: 400, height: 800 }, { width: 1920, height: 1080 });
    // The picture's bottom is at 512.5; the black under it runs to 800.
    expect(place.bottom).toBeCloseTo(512.5 - 225 * 0.05, 6);
    expect(place.left).toBe(0);
    expect(place.width).toBe(400);
  });

  it("is sized a twentieth of the picture's shorter side, so it scales with the picture", () => {
    expect(captionPlaceIn({ width: 1600, height: 900 }, { width: 1440, height: 1080 })).toEqual({
      left: 200,
      width: 1200,
      bottom: 855,
      fontSize: 45,
    });
  });

  it("keeps the margin a page names under the caption, not its own twentieth", () => {
    const box = { width: 1920, height: 1080 };
    expect(captionPlaceIn(box, box).bottom).toBeCloseTo(1026, 6);
    expect(captionPlaceIn(box, box, { marginShare: 0.03 }).bottom).toBeCloseTo(1047.6, 6);
  });

  it("stands above a television's bottom margin where that is higher than its own (D814 C14)", () => {
    const box = { width: 1920, height: 1080 };
    expect(captionPlaceIn(box, box, { marginShare: 0.03, leastBelow: 54 }).bottom).toBeCloseTo(
      1026,
      6,
    );
    expect(captionPlaceIn(box, box, { marginShare: 0.05, leastBelow: 20 }).bottom).toBeCloseTo(
      1026,
      6,
    );
  });
});

/** A cue as a <track> loads it: its words parsed by the browser, due from 1 s to 2.5 s. */
function cueOf(text: string): {
  getCueAsHTML: () => DocumentFragment;
  startTime: number;
  endTime: number;
} {
  return {
    startTime: 1,
    endTime: 2.5,
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append(text);
      return parts;
    },
  };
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

afterEach(() => {
  document.body.replaceChildren();
});

function videoOnPage(): HTMLVideoElement {
  const video = document.createElement("video");
  document.body.append(video);
  // At 1 s, where the test's cues are due (D708).
  Object.defineProperty(video, "currentTime", { value: 1, configurable: true });
  return video;
}

function captionBeside(video: HTMLVideoElement): HTMLElement {
  const caption = video.nextElementSibling;
  if (!(caption instanceof HTMLElement) || !caption.classList.contains("test-caption")) {
    throw new Error("no page caption beside the video");
  }
  return caption;
}

describe("the page's caption follows the track's active cues (D612)", () => {
  it("shows the words of the cue active now, and nothing once none is", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, { className: "test-caption" });
    const caption = captionBeside(video);
    expect(caption.hidden).toBe(true);
    track.set([cueOf("Over here")]);
    expect(caption.hidden).toBe(false);
    expect(caption.textContent).toBe("Over here");
    track.set([]);
    expect(caption.hidden).toBe(true);
    expect(caption.textContent).toBe("");
  });

  it("stacks cues active together, a line each, in the track's order", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, { className: "test-caption" });
    track.set([cueOf("First"), cueOf("Second")]);
    const lines = [...captionBeside(video).children].map((line) => line.textContent);
    expect(lines).toEqual(["First", "Second"]);
  });

  it("takes the cue's text as words, never as markup", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, { className: "test-caption" });
    track.set([cueOf("<img src=x>")]);
    const caption = captionBeside(video);
    expect(caption.querySelector("img")).toBeNull();
    expect(caption.textContent).toBe("<img src=x>");
  });

  it("is hidden from a screen reader, which no caption is read out by", () => {
    const video = videoOnPage();
    drawPageCaption(video, trackOf(), { className: "test-caption" });
    expect(captionBeside(video).getAttribute("aria-hidden")).toBe("true");
  });

  it("draws nothing while the video is in the browser's picture-in-picture window, and again once back", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, { className: "test-caption" });
    track.set([cueOf("Over here")]);
    const caption = captionBeside(video);
    Object.defineProperty(document, "pictureInPictureElement", {
      value: video,
      configurable: true,
    });
    video.dispatchEvent(new Event("enterpictureinpicture"));
    expect(caption.hidden).toBe(true);
    Reflect.deleteProperty(document, "pictureInPictureElement");
    video.dispatchEvent(new Event("leavepictureinpicture"));
    expect(caption.hidden).toBe(false);
    expect(caption.textContent).toBe("Over here");
  });

  it("is taken away with its listening", () => {
    const video = videoOnPage();
    const track = trackOf();
    const caption = drawPageCaption(video, track, { className: "test-caption" });
    caption.remove();
    expect(video.nextElementSibling).toBeNull();
    track.set([cueOf("Late")]);
    expect(document.body.textContent).toBe("");
  });
});

/** A cue as a <track> loads it, its text and times as well: what Simple finds its line by. */
function timedCueOf(
  text: string,
  startTime = 1,
  endTime = 2.5,
): ReturnType<typeof cueOf> & { text: string; startTime: number; endTime: number } {
  return { ...cueOf(text), text, startTime, endTime };
}

/** The test's caption drawn Simple: each named line at a place, a share of the picture, or left out. */
function simplyDrawn(lines: Record<string, SimpleLine>): CaptionLook {
  return {
    className: "test-caption",
    simple: new Map(
      Object.entries(lines).map(([words, line]) => [simpleLineKey(150, words), line]),
    ),
  };
}

function placedAt(x: number, y: number, alignment = 2): SimpleLine {
  return { kind: "drawn", at: { x, y, alignment }, shown: undefined };
}

function placedBeside(video: HTMLVideoElement): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".test-caption--placed")].filter(
    (line) => line.parentElement === video.parentElement,
  );
}

describe("Simple draws placed lines at their places (D616 §3)", () => {
  it("draws a placed cue at its place on the picture and the rest at the foot", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, simplyDrawn({ "A sign": placedAt(0.25, 0.5, 7) }));
    // Shifted by the subtitle offset: found by its length and words, not its times.
    track.set([timedCueOf("A sign", 0.5, 2), timedCueOf("Spoken")]);
    expect(captionBeside(video).textContent).toBe("Spoken");
    const placed = placedBeside(video);
    expect(placed.map((line) => line.textContent)).toEqual(["A sign"]);
    expect(placed[0]?.getAttribute("aria-hidden")).toBe("true");
    // Its top left corner at its point, \an7.
    expect(placed[0]?.style.transform).toBe("translate(0%, 0%)");
    expect(placed[0]?.style.translate).toBe("none");
    track.set([]);
    expect(placedBeside(video)).toHaveLength(0);
  });

  it("draws eight placed lines at once and leaves a ninth out", () => {
    const video = videoOnPage();
    const track = trackOf();
    const words = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
    drawPageCaption(
      video,
      track,
      simplyDrawn(
        Object.fromEntries(words.map((word, index) => [word, placedAt(0.1 * index, 0.1)])),
      ),
    );
    track.set(words.map((word) => timedCueOf(word)));
    expect(placedBeside(video).map((line) => line.textContent)).toEqual([
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
      "Seven",
      "Eight",
    ]);
    expect(captionBeside(video).hidden).toBe(true);
  });

  it("leaves out a cue Simple leaves out, a drawing", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, simplyDrawn({ "Drawn sign": { kind: "leftOut" } }));
    track.set([timedCueOf("Drawn sign"), timedCueOf("Spoken")]);
    expect(captionBeside(video).textContent).toBe("Spoken");
    expect(placedBeside(video)).toHaveLength(0);
  });

  it("takes its placed lines away with it", () => {
    const video = videoOnPage();
    const track = trackOf();
    const caption = drawPageCaption(video, track, simplyDrawn({ "A sign": placedAt(0.5, 0.5) }));
    track.set([timedCueOf("A sign")]);
    caption.remove();
    expect(document.body.textContent).toBe("");
  });
});

describe("Simple stacks lines at one alignment's place (D659)", () => {
  /** The tops of the placed lines beside video, in CSS px, each line lineHeight tall. */
  const topsOf = (lines: Record<string, SimpleLine>, words: readonly string[]): number[] => {
    const video = videoOnPage();
    for (const [name, value] of Object.entries({
      clientWidth: 1000,
      clientHeight: 500,
      videoWidth: 1000,
      videoHeight: 500,
    })) {
      Object.defineProperty(video, name, { value });
    }
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    const track = trackOf();
    drawPageCaption(video, track, simplyDrawn(lines));
    track.set(words.map((word) => timedCueOf(word)));
    const tops = placedBeside(video).map((line) => Number.parseFloat(line.style.top));
    vi.restoreAllMocks();
    return tops;
  };
  const stackedAt = (x: number, y: number, alignment: number): SimpleLine => ({
    kind: "drawn",
    at: { x, y, alignment, isByAlignment: true },
    shown: undefined,
  });

  it("stacks lines at the top downward, in the track's order, the first at the place", () => {
    const top = stackedAt(0.5, 0.1, 8);
    const [first = 0, second = 0] = topsOf({ "Sung one": top, "Sung two": top }, [
      "Sung one",
      "Sung two",
    ]);
    expect(first).toBeCloseTo(50);
    expect(second).toBeCloseTo(90);
  });

  it("stacks lines at the bottom's left upward, the later over the earlier", () => {
    const corner = stackedAt(0.1, 0.9, 1);
    const [first = 0, second = 0] = topsOf({ "Low one": corner, "Low two": corner }, [
      "Low one",
      "Low two",
    ]);
    // Its top is its point: translated up by its own height, as \an1 stands it.
    expect(first).toBeCloseTo(450);
    expect(second).toBeCloseTo(450 - 40);
  });

  it("stands two lines placed by \\pos at one point both at it, overlapping, as the file sets them (D700)", () => {
    const [first = 0, second = 0] = topsOf(
      { "Sign one": placedAt(0.5, 0.1, 8), "Sign two": placedAt(0.5, 0.1, 8) },
      ["Sign one", "Sign two"],
    );
    expect(first).toBeCloseTo(50);
    expect(second).toBeCloseTo(50);
  });

  it("stands a bottom-row placed line at its point over the foot caption's speech, which stays (D700)", () => {
    // The foot caption, 40 px tall, its bottom at 475: a line placed by \an2 at 460 lies over it.
    const [low = 0] = topsOf({ "Low sign": placedAt(0.5, 0.92, 2) }, ["Low sign", "Spoken"]);
    expect(low).toBeCloseTo(460);
    const foot = document.querySelector<HTMLElement>(".test-caption:not(.test-caption--placed)");
    expect(foot?.textContent).toBe("Spoken");
  });

  it("stands a line placed beside the foot caption's words and one under them each at its point (D700)", () => {
    const [beside = 0, under = 0] = topsOf(
      { "Corner sign": placedAt(0.05, 0.92, 1), "Low sign": placedAt(0.5, 0.92, 2) },
      ["Corner sign", "Low sign", "Spoken"],
    );
    expect(beside).toBeCloseTo(460);
    expect(under).toBeCloseTo(460);
  });

  it("leaves a bottom-row placed line where it is while no foot caption shows (D660)", () => {
    const [low = 0] = topsOf({ "Low sign": placedAt(0.5, 0.92, 2) }, ["Low sign"]);
    expect(low).toBeCloseTo(460);
  });
});

describe("where a placed line stands (D616 §3)", () => {
  const shown = { left: 100, top: 50, width: 800, height: 450 };

  it("puts its point at its share of the picture, the picture's own place in the box added", () => {
    expect(placedLineIn(shown, { x: 0.5, y: 0.2, alignment: 2 })).toEqual({
      left: 500,
      top: 140,
      transform: "translate(-50%, -100%)",
    });
  });

  it("stands the line by the point its alignment names, a numeric keypad's", () => {
    const by = (alignment: number): string =>
      placedLineIn(shown, { x: 0, y: 0, alignment }).transform;
    expect([1, 3, 5, 7, 9].map(by)).toEqual([
      "translate(0%, -100%)",
      "translate(-100%, -100%)",
      "translate(-50%, -50%)",
      "translate(0%, 0%)",
      "translate(-100%, 0%)",
    ]);
  });
});

describe("a placed line kept on the picture (D616 §3)", () => {
  const shown = { left: 100, top: 50, width: 800, height: 450 };

  it("leaves a line that lies on the picture where its author put it", () => {
    expect(movedOntoPicture(shown, { left: 300, top: 200, width: 200, height: 30 })).toEqual({
      across: 0,
      down: 0,
    });
  });

  it("moves a line running past the right or the bottom edge back onto the picture", () => {
    expect(movedOntoPicture(shown, { left: 600, top: 490, width: 400, height: 30 })).toEqual({
      across: -100,
      down: -20,
    });
  });

  it("moves a line running past the left or the top edge back onto the picture", () => {
    expect(movedOntoPicture(shown, { left: 40, top: 20, width: 200, height: 30 })).toEqual({
      across: 60,
      down: 30,
    });
  });

  it("keeps the left edge of a line wider than the picture on it", () => {
    expect(movedOntoPicture(shown, { left: 300, top: 200, width: 900, height: 30 }).across).toBe(
      -200,
    );
  });
});

describe("Simple draws a line in its file's colours (D656 §1)", () => {
  const look = {
    colours: { text: "rgb(255 255 0)", outline: "rgb(0 0 128)" },
    karaoke: undefined,
  };

  it("draws a line at the foot and a placed one in their text colours, their outline in place of the dark edge", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      simplyDrawn({
        spoken: { kind: "drawn", at: undefined, shown: undefined, look },
        "A sign": { kind: "drawn", at: { x: 0.5, y: 0.5, alignment: 2 }, shown: undefined, look },
      }),
    );
    track.set([timedCueOf("spoken"), timedCueOf("A sign")]);
    const lines = [
      captionBeside(video).firstElementChild,
      placedBeside(video)[0]?.firstElementChild,
    ].map((line) => (line instanceof HTMLElement ? line.style : undefined));
    for (const style of lines) {
      expect(style?.color).toBe("rgb(255 255 0)");
      expect(style?.textShadow).toContain("rgb(0 0 128)");
      expect(style?.textShadow).not.toContain("rgb(0 0 0)");
    }
  });

  it("leaves a line Simple read no colours for in the caption's own", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, simplyDrawn({ "A sign": placedAt(0.5, 0.5) }));
    track.set([timedCueOf("Unlisted"), timedCueOf("A sign")]);
    const lines = [
      captionBeside(video).firstElementChild,
      placedBeside(video)[0]?.firstElementChild,
    ].map((line) => (line instanceof HTMLElement ? line.style : undefined));
    for (const style of lines) {
      expect(style?.color).toBe("");
      expect(style?.textShadow).toBe("");
    }
  });

  it("keeps a coloured line's emphasis", () => {
    const video = videoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      simplyDrawn({ "Leaning words": { kind: "drawn", at: undefined, shown: undefined, look } }),
    );
    const cue = {
      ...timedCueOf("<i>Leaning</i> words"),
      getCueAsHTML: () => {
        const parts = document.createDocumentFragment();
        const leaning = document.createElement("i");
        leaning.append("Leaning");
        parts.append(leaning, " words");
        return parts;
      },
    };
    track.set([cue]);
    expect(captionBeside(video).querySelector("i")?.textContent).toBe("Leaning");
  });
});

/** A video whose time and pause the test sets, as playing moves them. */
type PlayingVideo = HTMLVideoElement & {
  at: (seconds: number) => void;
  setPaused: (isPaused: boolean) => void;
};

/** A video on the page whose time, pause and rate the test sets, as playing moves them. */
function playingVideoOnPage(): PlayingVideo {
  const video = videoOnPage();
  let currentTime = 0;
  let isPaused = false;
  let playbackRate = 1;
  Object.defineProperties(video, {
    currentTime: { get: () => currentTime, set: (time: number) => (currentTime = time) },
    paused: { get: () => isPaused },
    playbackRate: { get: () => playbackRate, set: (rate: number) => (playbackRate = rate) },
  });
  return Object.assign(video, {
    at: (seconds: number) => {
      currentTime = seconds;
    },
    setPaused: (is: boolean) => {
      isPaused = is;
    },
  });
}

/** Plays video for seconds of its own time, the timers moving with it at its rate. */
function play(video: PlayingVideo, seconds: number): void {
  const step = 0.01;
  for (let played = 0; played < seconds - step / 2; played += step) {
    video.at(Math.round((video.currentTime + step) * 1000) / 1000);
    vi.advanceTimersByTime((step * 1000) / video.playbackRate);
  }
}

/** The test's caption drawn Simple, one line, 1.5 s long, at the foot, shown from 0.1 s to 1.2 s. */
const fadingAtFoot = simplyDrawn({
  softly: { kind: "drawn", at: undefined, shown: { from: 0.1, until: 1.2 } },
});

describe("Simple shows a fading line only inside its window (D653, D654)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides a fading cue before its window, shows it inside, hides it after", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    const caption = captionBeside(video);
    video.at(10);
    track.set([timedCueOf("softly", 10, 11.5)]);
    expect(caption.hidden).toBe(true);
    play(video, 0.05);
    expect(caption.hidden).toBe(true);
    play(video, 0.1);
    expect(caption.hidden).toBe(false);
    expect(caption.textContent).toBe("softly");
    play(video, 1);
    expect(caption.hidden).toBe(false);
    play(video, 0.1);
    expect(caption.hidden).toBe(true);
    expect(caption.textContent).toBe("");
  });

  it("shows and hides a fading cue at its window's ends in the video's time at another rate", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    video.playbackRate = 2;
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    const caption = captionBeside(video);
    video.at(10);
    track.set([timedCueOf("softly", 10, 11.5)]);
    play(video, 0.15);
    expect(caption.hidden).toBe(false);
    play(video, 1.1);
    expect(caption.hidden).toBe(true);
  });

  it("shows or hides a fading cue as its time is right after a seek, paused or playing", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    const caption = captionBeside(video);
    video.at(10.5);
    track.set([timedCueOf("softly", 10, 11.5)]);
    expect(caption.hidden).toBe(false);
    // Paused, then sought past its window's end within the cue: no cuechange.
    video.setPaused(true);
    video.dispatchEvent(new Event("pause"));
    video.at(11.3);
    video.dispatchEvent(new Event("seeked"));
    expect(caption.hidden).toBe(true);
    // Sought back into its window, still paused.
    video.at(10.6);
    video.dispatchEvent(new Event("seeked"));
    expect(caption.hidden).toBe(false);
    // No time passes while paused, however long the page waits.
    vi.advanceTimersByTime(5000);
    expect(caption.hidden).toBe(false);
    // Sought to before its window's start and played on.
    video.at(10.02);
    video.dispatchEvent(new Event("seeked"));
    video.setPaused(false);
    video.dispatchEvent(new Event("play"));
    expect(caption.hidden).toBe(true);
    play(video, 0.1);
    expect(caption.hidden).toBe(false);
  });

  it("shows a placed fading cue at its place only inside its window", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      simplyDrawn({
        "A sign": {
          kind: "drawn",
          at: { x: 0.5, y: 0.5, alignment: 2 },
          shown: { from: 0.5, until: 1 },
        },
      }),
    );
    video.at(1);
    track.set([timedCueOf("A sign", 1, 2.5), timedCueOf("Spoken", 1, 2.5)]);
    expect(placedBeside(video)).toHaveLength(0);
    expect(captionBeside(video).textContent).toBe("Spoken");
    play(video, 0.6);
    expect(placedBeside(video).map((line) => line.textContent)).toEqual(["A sign"]);
    play(video, 0.5);
    expect(placedBeside(video)).toHaveLength(0);
    expect(captionBeside(video).textContent).toBe("Spoken");
  });

  it("waits for nothing once taken away", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    const caption = drawPageCaption(video, track, fadingAtFoot);
    video.at(10);
    track.set([timedCueOf("softly", 10, 11.5)]);
    caption.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

/** A karaoke line of three syllables, "Ve ", "lo " and "ra", lit at 0, 0.5 and 1 s into its cue. */
const singing = simplyDrawn({
  "Ve lo ra": {
    kind: "drawn",
    at: undefined,
    shown: undefined,
    look: {
      colours: { text: "rgb(255 255 0)", outline: "rgb(0 0 0)" },
      karaoke: {
        lit: "rgb(255 255 0)",
        unlit: "rgb(0 0 255)",
        syllables: [
          { start: 0, at: 0 },
          { start: 3, at: 0.5 },
          { start: 6, at: 1 },
        ],
        length: 8,
      },
    },
  },
});

/** Each piece of the caption's words beside video, and whether it is drawn lit. */
function litPiecesBeside(video: HTMLVideoElement): [string, boolean][] {
  return [...captionBeside(video).querySelectorAll("span span")].map((piece) => [
    piece.textContent,
    piece instanceof HTMLElement && piece.style.color === "rgb(255 255 0)",
  ]);
}

/** Whether each piece of the caption's words beside video is drawn lit. */
function isLitBeside(video: HTMLVideoElement): boolean[] {
  return litPiecesBeside(video).map(([, isLit]) => isLit);
}

describe("Simple lights a karaoke line syllable by syllable (D656 §2)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("draws each syllable unlit until its time, then lit, whole, to the line's end", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, singing);
    video.at(10);
    track.set([timedCueOf("Ve lo ra", 10, 11.5)]);
    expect(captionBeside(video).textContent).toBe("Ve lo ra");
    expect(litPiecesBeside(video)).toEqual([
      ["Ve ", true],
      ["lo ", false],
      ["ra", false],
    ]);
    play(video, 0.45);
    expect(isLitBeside(video)).toEqual([true, false, false]);
    play(video, 0.1);
    expect(isLitBeside(video)).toEqual([true, true, false]);
    play(video, 0.5);
    expect(isLitBeside(video)).toEqual([true, true, true]);
    // Nothing is still to light: the one wait is for the line's end, at 11.5 s (D708 §2).
    expect(vi.getTimerCount()).toBe(1);
    play(video, 0.45);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lights the right syllables at once after a seek, and waits for none while paused", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, singing);
    video.at(10.2);
    track.set([timedCueOf("Ve lo ra", 10, 11.5)]);
    video.setPaused(true);
    video.dispatchEvent(new Event("pause"));
    expect(vi.getTimerCount()).toBe(0);
    video.at(11.2);
    video.dispatchEvent(new Event("seeked"));
    expect(isLitBeside(video)).toEqual([true, true, true]);
    video.at(10.7);
    video.dispatchEvent(new Event("seeked"));
    expect(isLitBeside(video)).toEqual([true, true, false]);
    vi.advanceTimersByTime(5000);
    expect(isLitBeside(video)).toEqual([true, true, false]);
    video.setPaused(false);
    video.dispatchEvent(new Event("play"));
    play(video, 0.35);
    expect(isLitBeside(video)).toEqual([true, true, true]);
  });

  it("lights a syllable split by emphasis in each of its pieces, the emphasis kept", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, singing);
    video.at(10.6);
    const cue = {
      ...timedCueOf("Ve l<i>o r</i>a", 10, 11.5),
      getCueAsHTML: () => {
        const parts = document.createDocumentFragment();
        const leaning = document.createElement("i");
        leaning.append("o r");
        parts.append("Ve l", leaning, "a");
        return parts;
      },
    };
    track.set([cue]);
    expect(litPiecesBeside(video)).toEqual([
      ["Ve ", true],
      ["l", true],
      ["o ", true],
      ["r", false],
      ["a", false],
    ]);
    expect(captionBeside(video).querySelector("i")?.textContent).toBe("o r");
  });

  it("draws a karaoke line whose words its syllables do not match whole, in its text's colour", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, singing);
    video.at(10);
    const cue = {
      ...timedCueOf("Ve lo ra", 10, 11.5),
      getCueAsHTML: cueOf("Ve lo rana").getCueAsHTML,
    };
    track.set([cue]);
    expect(captionBeside(video).textContent).toBe("Ve lo rana");
    expect(litPiecesBeside(video)).toEqual([]);
    const line = captionBeside(video).firstElementChild;
    expect(line instanceof HTMLElement ? line.style.color : undefined).toBe("rgb(255 255 0)");
    // No syllable to light: the one wait is for the line's end, at 11.5 s (D708 §2).
    expect(vi.getTimerCount()).toBe(1);
    play(video, 1.5);
    expect(vi.getTimerCount()).toBe(0);
  });
});
