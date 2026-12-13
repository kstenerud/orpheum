// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { noteCanvasOffThePicture, pictureBoxOf } from "./subtitle-canvas-box.ts";
import { fakeClock } from "./test-caption.ts";

/** A DOMRect at [x, y] of [width, height]. */
function rect(
  [x, y]: readonly [number, number],
  [width, height]: readonly [number, number],
): DOMRect {
  return DOMRect.fromRect({ x, y, width, height });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the picture's box in its video element", () => {
  it("is the picture shown whole and centred, bars above and below a wide film", () => {
    expect(pictureBoxOf(rect([0, 0], [1920, 1080]), 1920, 800)).toEqual({
      x: 0,
      y: 140,
      width: 1920,
      height: 800,
    });
  });
});

describe("the styled subtitles' canvas", () => {
  it("is noted once per box it stands on off the picture, with both boxes, and not where it stands on it", async () => {
    // The 12-12 batch, item E: a styled line was seen off the picture on the owner's Fire TV.
    vi.useFakeTimers(fakeClock);
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { value: 1920 });
    Object.defineProperty(video, "videoHeight", { value: 800 });
    video.getBoundingClientRect = () => rect([0, 0], [1920, 1080]);
    const canvas = document.createElement("canvas");
    let canvasBox = rect([0, 0], [1920, 1080]);
    canvas.getBoundingClientRect = () => canvasBox;
    const notes: string[] = [];
    const stop = noteCanvasOffThePicture(video, canvas, (line) => notes.push(line));
    video.dispatchEvent(new Event("resize"));
    await vi.runAllTimersAsync();
    video.dispatchEvent(new Event("resize"));
    await vi.runAllTimersAsync();
    expect(notes).toEqual([
      "the styled subtitles' canvas stands at 0,0 1920×1080, the picture at 0,140 1920×800",
    ]);
    canvasBox = rect([0, 140], [1920, 800]);
    video.dispatchEvent(new Event("resize"));
    await vi.runAllTimersAsync();
    expect(notes).toHaveLength(1);
    stop();
  });
});
