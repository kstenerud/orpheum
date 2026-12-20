// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addFullscreenCaptions,
  FullscreenCaptions,
  type CaptionTimes,
  type CaptionTrack,
} from "./fullscreen-captions.ts";

/** A text track whose captions, once loaded, are at 10–12 s and 20–23 s. */
function trackOf(): CaptionTrack & { load: () => void; cues: CaptionTimes[] | null } {
  const track: CaptionTrack & { load: () => void; cues: CaptionTimes[] | null } = {
    mode: "disabled",
    cues: null,
    load: () => {
      track.cues = [
        { startTime: 10, endTime: 12 },
        { startTime: 20, endTime: 23 },
      ];
    },
  };
  return track;
}

describe("captions for the browser's own fullscreen (D254)", () => {
  it("are loaded hidden, shown only while the video is fullscreen", () => {
    const track = trackOf();
    const captions = new FullscreenCaptions(track, 0);
    expect(track.mode).toBe("hidden");
    captions.fullscreenChanged(true);
    expect(track.mode).toBe("showing");
    captions.fullscreenChanged(false);
    expect(track.mode).toBe("hidden");
  });

  it("move by the subtitle offset when loaded, and again by each change of it", () => {
    const track = trackOf();
    const captions = new FullscreenCaptions(track, 1500);
    captions.setOffsetMs(1000); // before they are loaded: nothing to move yet
    track.load();
    captions.loaded();
    expect(track.cues?.[0]).toEqual({ startTime: 11, endTime: 13 });
    captions.setOffsetMs(-500);
    expect(track.cues?.[0]).toEqual({ startTime: 9.5, endTime: 11.5 });
    expect(track.cues?.[1]).toEqual({ startTime: 19.5, endTime: 22.5 });
  });
});

/** Puts video in the page's picture-in-picture window, or takes it out, telling it as a browser does. */
function inPictureInPicture(video: HTMLVideoElement, isIn: boolean): void {
  Object.defineProperty(document, "pictureInPictureElement", {
    value: isIn ? video : null,
    configurable: true,
  });
  video.dispatchEvent(new Event(isIn ? "enterpictureinpicture" : "leavepictureinpicture"));
}

describe("captions in the browser's picture-in-picture window", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "pictureInPictureElement");
    document.body.replaceChildren();
  });

  it("are shown while the video is in it, and hidden again once it is back on the page", () => {
    const video = document.createElement("video");
    document.body.append(video);
    // A browser's <track> keeps one text track; happy-dom makes a new one at each read.
    const kept = trackOf();
    vi.spyOn(HTMLTrackElement.prototype, "track", "get").mockReturnValue(
      kept as unknown as TextTrack,
    );
    const { track, remove } = addFullscreenCaptions(
      video,
      { vttUrl: "https://core.test/subtitles/1.vtt", language: "en", label: "English" },
      0,
    );
    expect(track.mode).toBe("hidden");
    inPictureInPicture(video, true);
    expect(track.mode).toBe("showing");
    inPictureInPicture(video, false);
    expect(track.mode).toBe("hidden");
    remove();
  });
});
