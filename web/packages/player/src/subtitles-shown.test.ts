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
 * The browser's text track, as happy-dom gives a <track> none: its mode, and two cues at 10–12 s and
 * 20–23 s once loaded.
 */
function withTextTrack(): { mode: TextTrackMode; cues: { startTime: number; endTime: number }[] } {
  const track = {
    mode: "disabled" as TextTrackMode,
    cues: [
      { startTime: 10, endTime: 12 },
      { startTime: 20, endTime: 23 },
    ],
  };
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

describe("a subtitle shown over the video (D611)", () => {
  it("is the browser's own captions at all times when plain, with no JASSUB", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    const layer = drawSubtitles(video, { assText: plain, captions }, 0);
    expect(made).toHaveLength(0);
    expect(trackOf(video).src).toBe(captions.vttUrl);
    expect(track.mode).toBe("showing");
    // Leaving fullscreen keeps them shown: no layer draws them out of it.
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(track.mode).toBe("showing");
    layer.destroy();
    expect(video.querySelector("track")).toBeNull();
  });

  it("moves the plain captions by the subtitle offset", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    const layer = drawSubtitles(video, { assText: plain, captions }, 1500);
    trackOf(video).dispatchEvent(new Event("load"));
    expect(track.cues[0]).toEqual({ startTime: 11.5, endTime: 13.5 });
    layer.setOffsetMs(-500);
    expect(track.cues[1]).toEqual({ startTime: 19.5, endTime: 22.5 });
  });

  it("lifts the plain captions above the page's controls while they cover the video", () => {
    const track = withTextTrack();
    const cue = { startTime: 10, endTime: 12, line: "auto", snapToLines: true };
    track.cues = [cue];
    const video = videoOnPage();
    const layer = drawSubtitles(video, { assText: plain, captions }, 0);
    trackOf(video).dispatchEvent(new Event("load"));
    layer.setCoveredShare(0.4);
    // Placed as by a browser without lineAlign, as the test's is: a caption taken as two lines of a
    // sixteenth each has its bottom edge at 0.6 of the height where its line is 0.475 / 0.875.
    expect(cue.snapToLines).toBe(false);
    expect(cue.line).toBeCloseTo((0.475 / 0.875) * 100, 6);
  });

  it("is still drawn by JASSUB when its styling matters, the captions hidden out of fullscreen", () => {
    const track = withTextTrack();
    const video = videoOnPage();
    drawSubtitles(video, { assText: styled, captions }, 0);
    expect(made).toHaveLength(1);
    expect(track.mode).toBe("hidden");
  });

  it("is drawn by JASSUB when plain where the browser cannot show a text track", () => {
    // A browser whose <track> carries no text track.
    Reflect.deleteProperty(HTMLTrackElement.prototype, "track");
    const video = videoOnPage();
    expect("track" in document.createElement("track")).toBe(false);
    drawSubtitles(video, { assText: plain, captions }, 0);
    expect(made).toHaveLength(1);
  });
});
