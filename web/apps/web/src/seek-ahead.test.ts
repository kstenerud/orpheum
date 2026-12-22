// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  heldRestMs,
  heldTravelMs,
  landedWithinMs,
  landingShownForMs,
  SeekAhead,
  seekAskedEvent,
  seekRestMs,
  seekStepMs,
  soughtByOf,
} from "./seek-ahead.ts";
import {
  commandReleaseEventName,
  mediaRepeatWithinMs,
  type CommandRelease,
  type CommandSource,
} from "./input-commands.ts";
import { answerPlayerCommand } from "./player-commands.ts";

/** A SeekAhead on a clock the test moves, its seeks and its changes counted. */
function aheadOnClock(): {
  readonly ahead: SeekAhead;
  readonly seeks: number[];
  /** Tells the hold's release, as the input layer tells a key's or a controller's going up. */
  readonly release: (source?: CommandSource) => void;
  /** Moves the clock and the timers on by ms. */
  readonly pass: (ms: number) => void;
  readonly changes: () => number;
} {
  let nowMs = 0;
  let changes = 0;
  const seeks: number[] = [];
  const releases = new EventTarget();
  const ahead = new SeekAhead({
    seek: (positionMs) => seeks.push(positionMs),
    changed: () => {
      changes += 1;
    },
    releases,
    now: () => nowMs,
  });
  return {
    ahead,
    seeks,
    release: (source = "key") => {
      const detail: CommandRelease = { command: "right", source };
      releases.dispatchEvent(new CustomEvent(commandReleaseEventName, { detail }));
    },
    pass: (ms) => {
      nowMs += ms;
      vi.advanceTimersByTime(ms);
    },
    changes: () => changes,
  };
}

describe("a seek chosen before it is made (D369 §1; the owner, Fire TV, 2026-10-29)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves the place shown at each press of a held key without seeking, and seeks once, there, after its release", () => {
    const { ahead, seeks, release, pass, changes } = aheadOnClock();
    for (let press = 0; press < 5; press += 1) {
      ahead.step(
        1,
        { positionMs: 30_000, mostMs: 600_000 },
        { hold: press === 0 ? "start" : "continue" },
      );
      pass(50); // a remote's held key repeats
    }
    // The press's step, then 200 ms held at 30 s a second.
    expect(ahead.shownMs(30_250)).toBe(30_000 + seekStepMs + 6000);
    expect(changes()).toBe(5);
    pass(heldRestMs - 300); // a pause in the repeats, the key still down
    expect(seeks).toEqual([]);
    release();
    pass(seekRestMs - 1);
    expect(seeks).toEqual([]);
    pass(1);
    expect(seeks).toEqual([46_000]);
  });

  it("seeks once repeated presses nothing holds rest, as a media control's, which has no release", () => {
    const { ahead, seeks, pass } = aheadOnClock();
    ahead.step(-1, { positionMs: 300_000, mostMs: 600_000 }, {});
    pass(seekRestMs - 100);
    ahead.step(-1, { positionMs: 300_000, mostMs: 600_000 }, {});
    pass(seekRestMs - 1);
    expect(seeks).toEqual([]);
    pass(1);
    expect(seeks).toEqual([300_000 - 2 * seekStepMs]);
  });

  it("waits three quarters of a second for the next press, as Kodi does, so a slow presser's run is one seek (§3.2)", () => {
    const { ahead, seeks, pass } = aheadOnClock();
    ahead.step(1, { positionMs: 60_000, mostMs: 600_000 }, {});
    pass(700); // a slow second press, past the half second the rest once was
    ahead.step(1, { positionMs: 60_000, mostMs: 600_000 }, {});
    pass(749);
    expect(seeks).toEqual([]);
    pass(1);
    expect(seeks).toEqual([80_000]);
  });

  // The owner's Fire TV, 2026-12-09: its rewind key comes as a media control's seek at each repeat.
  it("moves a media control's held seek by the time held, and seeks a rest after its last, its release told late", () => {
    const { ahead, seeks, release, pass } = aheadOnClock();
    for (let action = 0; action < 12; action += 1) {
      ahead.step(
        -1,
        { positionMs: 600_000, mostMs: 6_000_000 },
        { hold: action === 0 ? "start" : "continue" },
      );
      pass(50);
    }
    // The press's ten seconds and 550 ms held at 120 s a second (a fiftieth of the film's length),
    // not twelve steps of ten.
    expect(ahead.shownMs(600_000)).toBe(600_000 - seekStepMs - 66_000);
    pass(mediaRepeatWithinMs - 50);
    release("media");
    pass(seekRestMs - mediaRepeatWithinMs - 1);
    expect(seeks).toEqual([]);
    pass(1);
    expect(seeks).toEqual([524_000]);
  });

  it("seeks anyway when a held key's release is never heard", () => {
    const { ahead, seeks, pass } = aheadOnClock();
    ahead.step(1, { positionMs: 0, mostMs: 600_000 }, { hold: "start" });
    pass(heldRestMs);
    expect(seeks).toEqual([seekStepMs]);
  });

  it("moves a held key by the time held, not by its repeats: the same however fast the device repeats (§3.1)", () => {
    const hold = (repeatEveryMs: number): number => {
      const { ahead, release, pass, seeks } = aheadOnClock();
      ahead.step(1, { positionMs: 0, mostMs: 7_200_000 }, { hold: "start" });
      for (let heldMs = repeatEveryMs; heldMs <= 6000; heldMs += repeatEveryMs) {
        pass(repeatEveryMs);
        ahead.step(1, { positionMs: 0, mostMs: 7_200_000 }, { hold: "continue" });
      }
      const shownMs = ahead.shownMs(0);
      expect(seeks).toEqual([]); // no seek while it is held
      release();
      return shownMs;
    };
    // A 2-hour film held 6 s: 1 s at 144 s a second (2%), 1.5 s at 432 s (6%), 3.5 s at 1080 s (15%).
    const expectedMs = seekStepMs + 144_000 + 1.5 * 432_000 + 3.5 * 1_080_000;
    expect(hold(50)).toBe(expectedMs); // Android's repeats, as a Fire TV's Silk passes them
    expect(hold(400)).toBe(expectedMs); // a slow device's
  });

  it("moves each stage the larger of its seconds and its part of the length: a short film by its seconds", () => {
    expect(heldTravelMs(0, 1_320_000)).toBe(0);
    expect(heldTravelMs(1000, 1_320_000)).toBe(30_000);
    expect(heldTravelMs(3000, 1_320_000)).toBe(30_000 + 1.5 * 90_000 + 0.5 * 240_000);
    expect(heldTravelMs(5000, 1_320_000)).toBe(30_000 + 1.5 * 90_000 + 2.5 * 240_000);
    expect(heldTravelMs(5000, Infinity)).toBe(30_000 + 1.5 * 90_000 + 2.5 * 240_000);
    expect(heldTravelMs(5000, 7_200_000)).toBe(144_000 + 1.5 * 432_000 + 2.5 * 1_080_000);
  });

  it("moves a press 10 s however many came before: only a held key's repeats go faster", () => {
    const { ahead, seeks, release, pass } = aheadOnClock();
    for (let press = 0; press < 30; press += 1) {
      ahead.step(1, { positionMs: 0, mostMs: 3_600_000 }, { hold: "start" });
      pass(100);
      release(); // pressed again and again, never held
    }
    for (let press = 0; press < 20; press += 1) {
      ahead.step(1, { positionMs: 0, mostMs: 3_600_000 }, {}); // a media control's, which nothing holds
      pass(100);
    }
    pass(seekRestMs);
    expect(seeks).toEqual([50 * seekStepMs]);
  });

  it("starts a held key again from a press at its release, and at a turn the other way", () => {
    const { ahead, release, pass } = aheadOnClock();
    ahead.step(1, { positionMs: 600_000, mostMs: 3_600_000 }, { hold: "start" });
    pass(1000); // its repeats' rest is under heldRestMs
    ahead.step(1, { positionMs: 600_000, mostMs: 3_600_000 }, { hold: "continue" });
    const heldToMs = 600_000 + seekStepMs + heldTravelMs(1000, 3_600_000);
    expect(ahead.shownMs(600_000)).toBe(heldToMs);
    release();
    ahead.step(1, { positionMs: 600_000, mostMs: 3_600_000 }, { hold: "start" });
    expect(ahead.shownMs(600_000)).toBe(heldToMs + seekStepMs);
    pass(100);
    ahead.step(-1, { positionMs: 600_000, mostMs: 3_600_000 }, { hold: "start" });
    expect(ahead.shownMs(600_000)).toBe(heldToMs);
  });

  it("never goes before the start nor past the end", () => {
    const { ahead, pass, seeks } = aheadOnClock();
    ahead.step(-1, { positionMs: 4000, mostMs: 20_000 }, {});
    expect(ahead.shownMs(4000)).toBe(0);
    pass(seekRestMs);
    ahead.landed();
    ahead.step(1, { positionMs: 15_000, mostMs: 20_000 }, {});
    expect(ahead.shownMs(15_000)).toBe(20_000);
    pass(seekRestMs);
    expect(seeks).toEqual([0, 20_000]);
  });

  it("shows the place a seek was sent to until the film arrives there, or a while has passed", () => {
    const { ahead, seeks, pass } = aheadOnClock();
    ahead.aim(300_000, 0);
    expect(seeks).toEqual([300_000]); // at once: a click on a video's timeline
    expect(ahead.shownMs(60_000)).toBe(300_000); // the film not there yet
    pass(landingShownForMs - 1);
    expect(ahead.shownMs(61_000)).toBe(300_000);
    expect(ahead.shownMs(300_000 + landedWithinMs)).toBe(300_000 + landedWithinMs); // arrived
    expect(ahead.shownMs(61_000)).toBe(61_000); // and its place is the film's from then on
    ahead.aim(500_000, 0);
    pass(landingShownForMs);
    expect(ahead.shownMs(61_000)).toBe(61_000); // never arrived: the film's place
  });

  it("shows the film's own place once told its seek landed, and makes a waiting seek at play or pause", () => {
    const { ahead, seeks } = aheadOnClock();
    ahead.aim(300_000, 0);
    ahead.landed();
    expect(ahead.shownMs(290_000)).toBe(290_000);
    ahead.step(1, { positionMs: 290_000, mostMs: 600_000 }, {});
    ahead.land();
    expect(seeks).toEqual([300_000, 300_000]);
  });

  it("tells the video what asked each seek, just before it is made: the command and where it came from", () => {
    // A cast's receiver on a Fire TV stepped back 10 s twice, a step no one meant, and the log
    // could not say what asked it (staging, 2026-10-29, file 5680).
    const video = document.createElement("video");
    Object.defineProperty(video, "duration", { value: 600 });
    video.currentTime = 100;
    const asked: { by: string | undefined; positionSeconds: number }[] = [];
    video.addEventListener(seekAskedEvent, (event) => {
      asked.push({ by: soughtByOf(event), positionSeconds: video.currentTime });
    });
    answerPlayerCommand(video, "seekBack", { source: "media" });
    expect(asked).toEqual([]); // not before the presses rest
    vi.advanceTimersByTime(seekRestMs);
    expect(asked).toEqual([{ by: "seekBack-media", positionSeconds: 100 }]);
    expect(video.currentTime).toBe(90);
    expect(soughtByOf(new Event(seekAskedEvent))).toBeUndefined();
  });
});
