// SPDX-License-Identifier: MPL-2.0

import { everyRight, noRight, type PlaybackRights } from "@orpheum/sdk/together";
import { describe, expect, it } from "vitest";

import {
  type Control,
  type ControlForm,
  controlSet,
  type ControlSetOf,
  type MediaKind,
  type OverlayDevice,
  rightsOf,
} from "./control-set.ts";

const computer: OverlayDevice = {
  isTelevision: false,
  isTouch: false,
  isVolumeSettable: true,
  hasVoicesToMix: false,
  isCasting: false,
  isReceiver: false,
};

/** Where a film, an episode, the last episode and music stand in their queue. */
const places: Record<string, Pick<ControlSetOf, "kind" | "hasPrevious" | "hasNext">> = {
  film: { kind: "film", hasPrevious: false, hasNext: false },
  episode: { kind: "episode", hasPrevious: true, hasNext: true },
  "last episode": { kind: "episode", hasPrevious: true, hasNext: false },
  music: { kind: "music", hasPrevious: true, hasNext: true },
};

/** Who: a host, someone alone, a guest given control, and a guest without it (R24). */
const people: Record<string, PlaybackRights> = {
  host: everyRight,
  alone: everyRight,
  "guest with control": everyRight,
  "guest without control": noRight,
};

/** The set for a place, a person and a form, with more's changes. */
function setOf(
  who: { readonly place: string; readonly person: string; readonly form: ControlForm },
  more: Partial<ControlSetOf> = {},
): readonly Control[] {
  return controlSet({
    ...places[who.place]!,
    rights: people[who.person]!,
    form: who.form,
    hasLevel: false,
    device: computer,
    ...more,
  });
}

/**
 * Each surface's controls for someone who may do everything (R43). Both bars have one set: ⏮ ▶ ⏭
 * within a queue, ▶ alone for a film, no steps (D766 §2, B6).
 */
const forEveryRight: Record<ControlForm, Record<string, readonly Control[]>> = {
  desktopBar: {
    film: ["play"],
    episode: ["previous", "play", "next"],
    "last episode": ["previous", "play"],
    music: ["previous", "play", "next"],
  },
  phoneBar: {
    film: ["play"],
    episode: ["previous", "play", "next"],
    "last episode": ["previous", "play"],
    music: ["previous", "play", "next"],
  },
  pad: {
    film: ["seekBack", "play", "seekForward"],
    episode: ["previous", "next", "seekBack", "play", "seekForward"],
    "last episode": ["previous", "seekBack", "play", "seekForward"],
    music: ["previous", "next", "seekBack", "play", "seekForward"],
  },
  overlay: {
    film: [
      "up",
      "seekBack",
      "play",
      "seekForward",
      "volume",
      "sound",
      "subtitles",
      "audio",
      "more",
      "fullScreen",
    ],
    episode: [
      "up",
      "previous",
      "seekBack",
      "play",
      "seekForward",
      "next",
      "volume",
      "sound",
      "subtitles",
      "audio",
      "more",
      "fullScreen",
    ],
    "last episode": [
      "up",
      "previous",
      "seekBack",
      "play",
      "seekForward",
      "volume",
      "sound",
      "subtitles",
      "audio",
      "more",
      "fullScreen",
    ],
    music: [
      "up",
      "previous",
      "seekBack",
      "play",
      "seekForward",
      "next",
      "volume",
      "sound",
      "subtitles",
      "audio",
      "more",
      "fullScreen",
    ],
  },
};

/** A guest without control: no playback control on any surface, the rest kept (R24, R45). */
const forNoRight: Record<ControlForm, readonly Control[]> = {
  desktopBar: [],
  phoneBar: [],
  pad: [],
  overlay: ["up", "volume", "sound", "subtitles", "audio", "more", "fullScreen"],
};

describe("the control set (R90)", () => {
  for (const form of Object.keys(forEveryRight) as ControlForm[]) {
    for (const place of Object.keys(places)) {
      for (const person of Object.keys(people)) {
        const expected =
          person === "guest without control" ? forNoRight[form] : forEveryRight[form][place]!;
        it(`${form}, ${place}, ${person}: ${expected.length === 0 ? "nothing" : expected.join(", ")}`, () => {
          expect(setOf({ place, person, form })).toEqual(expected);
        });
      }
    }
  }

  it("hides next on the last episode, not greys it (R11)", () => {
    for (const form of ["desktopBar", "phoneBar", "pad", "overlay"] as const) {
      expect(setOf({ place: "last episode", person: "host", form })).not.toContain("next");
    }
  });

  it("gives each right its own controls: pause, the steps, and previous and next (R24)", () => {
    const pauseOnly = { canPlayPause: true, canSeek: false, canNext: false };
    expect(setOf({ place: "episode", person: "host", form: "pad" }, { rights: pauseOnly })).toEqual(
      ["play"],
    );
    const seekOnly = { canPlayPause: false, canSeek: true, canNext: false };
    expect(setOf({ place: "episode", person: "host", form: "pad" }, { rights: seekOnly })).toEqual([
      "seekBack",
      "seekForward",
    ]);
    const nextOnly = { canPlayPause: false, canSeek: false, canNext: true };
    expect(setOf({ place: "episode", person: "host", form: "pad" }, { rights: nextOnly })).toEqual([
      "previous",
      "next",
    ]);
  });

  it("shows the pad's volume only where the screen reports a level, a guest's too (R43, R45)", () => {
    expect(setOf({ place: "film", person: "host", form: "pad" }, { hasLevel: true })).toContain(
      "volume",
    );
    expect(
      setOf({ place: "film", person: "guest without control", form: "pad" }, { hasLevel: true }),
    ).toEqual(["volume"]);
    for (const form of ["desktopBar", "phoneBar"] as const) {
      expect(setOf({ place: "film", person: "host", form }, { hasLevel: true })).not.toContain(
        "volume",
      );
    }
    // The overlay's volume is 🔊's, the device's to set, not the screen's level (D774 §8).
    expect(setOf({ place: "film", person: "host", form: "overlay" }, { hasLevel: true })).toEqual(
      setOf({ place: "film", person: "host", form: "overlay" }, { hasLevel: false }),
    );
  });

  it("draws the bar as a part of the pad, in the same order (R43)", () => {
    const kinds: readonly MediaKind[] = ["film", "episode", "music"];
    for (const kind of kinds) {
      const place = kind === "music" ? "music" : kind;
      const pad = setOf({ place, person: "host", form: "pad" });
      for (const form of ["desktopBar", "phoneBar"] as const) {
        const bar = setOf({ place, person: "host", form });
        expect(bar.every((control) => pad.includes(control))).toBe(true);
      }
    }
  });
});

describe("the overlay's own buttons (D407 §2)", () => {
  const overlay = (device: Partial<OverlayDevice>): readonly Control[] =>
    setOf(
      { place: "film", person: "host", form: "overlay" },
      { device: { ...computer, ...device } },
    );

  it("shows no volume on a television, a touch screen or where the page cannot set the volume, alone", () => {
    for (const device of [{ isTelevision: true }, { isTouch: true }, { isVolumeSettable: false }]) {
      expect(overlay(device)).not.toContain("volume");
      expect(overlay(device)).toContain("fullScreen");
    }
  });

  it("shows the volume everywhere while a session's voices mix with the film (the owner, 2026-11-07)", () => {
    for (const device of [{ isTelevision: true }, { isTouch: true }, { isVolumeSettable: false }]) {
      expect(overlay({ ...device, hasVoicesToMix: true })).toContain("volume");
    }
  });

  it("shows a cast's receiver's volume on a computer alone, its remote holding it elsewhere", () => {
    const receiver = { isReceiver: true, hasVoicesToMix: true };
    expect(overlay(receiver)).toContain("volume");
    expect(overlay({ ...receiver, isTelevision: true })).not.toContain("volume");
    expect(overlay({ ...receiver, isTouch: true })).not.toContain("volume");
  });

  it("shows 🔊's Sound on a television, a touch screen and where the page cannot set the volume, never on a cast's receiver (D774 §12)", () => {
    for (const device of [{ isTelevision: true }, { isTouch: true }, { isVolumeSettable: false }]) {
      expect(overlay(device)).toContain("sound");
      expect(overlay({ ...device, isReceiver: true })).not.toContain("sound");
    }
  });

  it("shows no full screen while this device casts, this screen being the remote (R55)", () => {
    expect(overlay({ isCasting: true })).not.toContain("fullScreen");
    expect(overlay({ isCasting: false })).toContain("fullScreen");
  });

  it("shows no way up and no menus on a cast's receiver (D407 §12)", () => {
    const shown = overlay({ isReceiver: true });
    expect(shown).not.toContain("up");
    expect(shown).not.toContain("subtitles");
    expect(shown).not.toContain("audio");
    expect(shown).not.toContain("more");
  });
});

describe("rightsOf, what a source lets its person do", () => {
  it("gives a guest the next episode only where the host gave it", () => {
    expect(rightsOf({ canNext: false }).canNext).toBe(false);
    expect(rightsOf({ canNext: true }).canNext).toBe(true);
    expect(rightsOf({})).toEqual(everyRight);
  });
});
