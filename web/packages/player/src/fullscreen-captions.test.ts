// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { FullscreenCaptions, type CaptionTimes, type CaptionTrack } from "./fullscreen-captions.ts";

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

  it("show always when plain, in and out of fullscreen (D611)", () => {
    const track = trackOf();
    const captions = new FullscreenCaptions(track, 0, { shown: "always" });
    expect(track.mode).toBe("showing");
    captions.fullscreenChanged(true);
    captions.fullscreenChanged(false);
    expect(track.mode).toBe("showing");
  });
});

/** A text track whose VTTCues, once loaded, stand on the browser's own line, at 10–12 s. */
function vttTrackOf(): CaptionTrack & { load: () => void; cues: CaptionTimes[] | null } {
  const track: CaptionTrack & { load: () => void; cues: CaptionTimes[] | null } = {
    mode: "disabled",
    cues: null,
    load: () => {
      track.cues = [
        { startTime: 10, endTime: 12, line: "auto", snapToLines: true, lineAlign: "start" },
      ];
    },
  };
  return track;
}

const ownLine = { line: "auto", snapToLines: true, lineAlign: "start" };

describe("captions under the page's controls (D611)", () => {
  it("stand above the controls while they show, and back on their own line as they hide", () => {
    const track = vttTrackOf();
    const captions = new FullscreenCaptions(track, 0, { shown: "always" });
    track.load();
    captions.loaded();
    captions.setCoveredShare(0.25);
    expect(track.cues?.[0]).toMatchObject({ line: 75, snapToLines: false, lineAlign: "end" });
    captions.setCoveredShare(0.3);
    expect(track.cues?.[0]).toMatchObject({ line: 70, snapToLines: false, lineAlign: "end" });
    captions.setCoveredShare(0);
    expect(track.cues?.[0]).toMatchObject(ownLine);
  });

  it.each([
    // Chromium's bottom edge: line + (1 - line) * height = 0.8 where the line is 5/7.
    ["byOwnShare" as const, (0.5 / 0.7) * 100],
    // Firefox's: line + height / 2 = 0.8 where the line is 0.65.
    ["byMiddle" as const, 65],
  ])(
    "stand with their bottom edge above the controls where the browser places them %s",
    (placing, line) => {
      const track = vttTrackOf();
      // A line a tenth of the height: a caption of two lines and the spare one is 0.3 high.
      const captions = new FullscreenCaptions(track, 0, {
        shown: "always",
        reckoned: {
          placing,
          heightOfALine: () => 0.1,
        },
      });
      track.load();
      const cue = track.cues?.[0];
      if (cue === undefined) {
        throw new Error("the track loaded no caption");
      }
      cue.text = "one\ntwo\n";
      captions.loaded();
      captions.setCoveredShare(0.2);
      expect(cue.line).toBeCloseTo(line, 6);
      expect(cue.snapToLines).toBe(false);
    },
  );

  it("loaded while the controls show stand above them", () => {
    const track = vttTrackOf();
    const captions = new FullscreenCaptions(track, 0, { shown: "always" });
    captions.setCoveredShare(0.2);
    track.load();
    captions.loaded();
    expect(track.cues?.[0]).toMatchObject({ line: 80, snapToLines: false, lineAlign: "end" });
  });

  it("stay on their own line in the video's own fullscreen, where the page draws no controls", () => {
    const track = vttTrackOf();
    const captions = new FullscreenCaptions(track, 0, { shown: "always" });
    track.load();
    captions.loaded();
    captions.setCoveredShare(0.25);
    captions.fullscreenChanged(true);
    expect(track.cues?.[0]).toMatchObject(ownLine);
    captions.fullscreenChanged(false);
    expect(track.cues?.[0]).toMatchObject({ line: 75 });
  });
});
