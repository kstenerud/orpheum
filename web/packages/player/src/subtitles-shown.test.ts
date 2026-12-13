// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawSubtitles } from "./subtitles.ts";
import { fakeClock } from "./test-caption.ts";

/** Each JASSUB the code under test made, by the options it was made with. */
const made = vi.hoisted(() => [] as unknown[]);

/** Each JASSUB's canvas, as JASSUB keeps it, in the order they were made. */
const canvases = vi.hoisted(() => [] as HTMLCanvasElement[]);

vi.mock("jassub", () => ({
  default: class {
    timeOffset = 0;
    constructor(options: unknown) {
      made.push(options);
      const canvas = document.createElement("canvas");
      // Where JASSUB keeps its canvas, which the code under test reads.
      Reflect.set(this, "_canvas", canvas);
      canvases.push(canvas);
    }
    resize(): Promise<void> {
      return Promise.resolve();
    }
    destroy(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

const header = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
].join("\n");
const plain = `${header}\nDialogue: 0,0:00:10.00,0:00:12.00,Default,,0,0,0,,Over {\\i1}here{\\i0}\n`;
const styled = `${header}\nDialogue: 0,0:00:10.00,0:00:12.00,Default,,0,0,0,,{\\an8}Up there\n`;
const captions = { vttUrl: "https://core.test/subtitles/1.vtt", language: "en", label: "English" };

/** The track the layer added to video: its element and its text track. */
function trackOf(video: HTMLVideoElement): HTMLTrackElement {
  const element = video.querySelector("track");
  if (element === null) {
    throw new Error("no <track> was added");
  }
  return element;
}

/**
 * The browser's text track, as happy-dom gives a <track> none: its mode, two cues at 10–12 s and
 * 20–23 s once loaded, and those active now, none.
 */
function withTextTrack(): EventTarget & {
  mode: TextTrackMode;
  cues: { startTime: number; endTime: number }[];
  activeCues: null;
} {
  const mode: TextTrackMode = "disabled";
  const track = Object.assign(new EventTarget(), {
    mode,
    cues: [
      { startTime: 10, endTime: 12 },
      { startTime: 20, endTime: 23 },
    ],
    activeCues: null,
  });
  Object.defineProperty(HTMLTrackElement.prototype, "track", {
    configurable: true,
    get: () => track,
  });
  return track;
}

/** The page's own <track> text track, which each test's stand-in replaces. */
const pagesTrack = Object.getOwnPropertyDescriptor(HTMLTrackElement.prototype, "track");

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  made.length = 0;
  canvases.length = 0;
  if (pagesTrack !== undefined) {
    Object.defineProperty(HTMLTrackElement.prototype, "track", pagesTrack);
  }
  document.body.replaceChildren();
});

function videoOnPage(): HTMLVideoElement {
  const video = document.createElement("video");
  document.body.append(video);
  return video;
}

describe("a subtitle shown over the video (D611, D612)", () => {
  it("is the page's own caption when plain, the track hidden, with no JASSUB", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    const layer = drawSubtitles(
      video,
      { assText: plain, captions, captionClass: "test-caption" },
      0,
    );
    expect(made).toHaveLength(0);
    expect(trackOf(video).src).toBe(captions.vttUrl);
    // Hidden: its cues are active for the page's caption, and the browser draws none of them.
    expect(track.mode).toBe("hidden");
    expect(document.querySelectorAll(".test-caption")).toHaveLength(1);
    layer.destroy();
    expect(video.querySelector("track")).toBeNull();
    expect(document.querySelector(".test-caption")).toBeNull();
  });

  it("is the browser's own captions in the video's own fullscreen, where the page is not seen", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    drawSubtitles(video, { assText: plain, captions, captionClass: "test-caption" }, 0);
    video.dispatchEvent(new Event("webkitbeginfullscreen"));
    expect(track.mode).toBe("showing");
    video.dispatchEvent(new Event("webkitendfullscreen"));
    expect(track.mode).toBe("hidden");
  });

  it("moves the plain captions by the subtitle offset", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    const layer = drawSubtitles(
      video,
      { assText: plain, captions, captionClass: "test-caption" },
      1500,
    );
    trackOf(video).dispatchEvent(new Event("load"));
    expect(track.cues[0]).toEqual({ startTime: 11.5, endTime: 13.5 });
    layer.setOffsetMs(-500);
    expect(track.cues[1]).toEqual({ startTime: 19.5, endTime: 22.5 });
  });

  it("is still drawn by JASSUB when its styling matters, the captions hidden, no page caption", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    drawSubtitles(video, { assText: styled, captions, captionClass: "test-caption" }, 0);
    expect(made).toHaveLength(1);
    expect(track.mode).toBe("hidden");
    expect(document.querySelector(".test-caption")).toBeNull();
  });

  it("drawn by JASSUB, has its canvas standing off the picture noted for the log until it is taken down", async () => {
    // The 12-12 batch, item E: a styled line was seen off the picture on the owner's Fire TV.
    vi.useFakeTimers(fakeClock);
    // A note for the core's log is said on the console first (noteForTheLog).
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    withTextTrack();
    const video = videoOnPage();
    Object.defineProperty(video, "videoWidth", { value: 1920 });
    Object.defineProperty(video, "videoHeight", { value: 800 });
    video.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 1920, height: 1080 });
    const layer = drawSubtitles(
      video,
      { assText: styled, captions, captionClass: "test-caption" },
      0,
    );
    const [canvas] = canvases;
    if (canvas === undefined) {
      throw new Error("no JASSUB was made");
    }
    // The canvas covers the whole element, bars and all, not the picture inside it.
    canvas.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 0, y: 0, width: 1920, height: 1080 });
    video.dispatchEvent(new Event("loadedmetadata"));
    await vi.runAllTimersAsync();
    expect(noted.mock.calls).toEqual([
      [
        "Orpheum:",
        "the styled subtitles' canvas stands at 0,0 1920×1080, the picture at 0,140 1920×800",
      ],
    ]);
    layer.destroy();
    canvas.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 960, height: 540 });
    video.dispatchEvent(new Event("resize"));
    await vi.runAllTimersAsync();
    expect(noted).toHaveBeenCalledTimes(1);
  });

  it("is drawn by JASSUB when plain where the browser cannot show a text track", () => {
    // A browser whose <track> carries no text track.
    Reflect.deleteProperty(HTMLTrackElement.prototype, "track");
    const video = videoOnPage();
    expect("track" in document.createElement("track")).toBe(false);
    drawSubtitles(video, { assText: plain, captions, captionClass: "test-caption" }, 0);
    expect(made).toHaveLength(1);
  });
});

describe("a subtitle shown in the style the person chose (D616)", () => {
  it("is the page's own caption in Simple, however its styling matters, with no JASSUB", () => {
    withTextTrack();
    const video = videoOnPage();
    drawSubtitles(
      video,
      { assText: styled, captions, captionClass: "test-caption", style: "simple" },
      0,
    );
    expect(made).toHaveLength(0);
    expect(document.querySelectorAll(".test-caption")).toHaveLength(1);
  });

  it("is drawn by JASSUB in Full, however plain, no page caption", () => {
    withTextTrack();
    const video = videoOnPage();
    drawSubtitles(
      video,
      { assText: plain, captions, captionClass: "test-caption", style: "full" },
      0,
    );
    expect(made).toHaveLength(1);
    expect(document.querySelector(".test-caption")).toBeNull();
  });

  it("is drawn as before in Automatic", () => {
    withTextTrack();
    const video = videoOnPage();
    drawSubtitles(
      video,
      { assText: plain, captions, captionClass: "test-caption", style: "automatic" },
      0,
    );
    drawSubtitles(
      video,
      { assText: styled, captions, captionClass: "test-caption", style: "automatic" },
      0,
    );
    expect(made).toHaveLength(1);
  });

  it("is drawn by JASSUB in Simple where the browser cannot show a text track", () => {
    Reflect.deleteProperty(HTMLTrackElement.prototype, "track");
    const video = videoOnPage();
    drawSubtitles(
      video,
      { assText: styled, captions, captionClass: "test-caption", style: "simple" },
      0,
    );
    expect(made).toHaveLength(1);
  });
});
