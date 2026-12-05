// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawSubtitles } from "./subtitles.ts";

/** Each JASSUB the code under test made, by the options it was made with. */
const made = vi.hoisted(() => [] as unknown[]);

vi.mock("jassub", () => ({
  default: class {
    timeOffset = 0;
    constructor(options: unknown) {
      made.push(options);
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
  made.length = 0;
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
