// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { heardVolumeOf, levelByVolume } from "@orpheum/player/without-hls";
import { soundChangeCauseOf } from "@orpheum/sdk/sound-change-cause";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handOver, handOverSeeks, isReadyToTakeOver } from "./play-handover.ts";
import { handedOverTo, seenAfter, type Seen } from "./play-opened.ts";
import { directDecision } from "./test-fixtures.ts";

/** A video standing at currentTime, holding the buffered ranges, with readyState, playing or not. */
function videoAt(
  at: { currentTime: number; readyState: number; isPaused?: boolean },
  buffered: readonly (readonly [number, number])[] = [],
): HTMLVideoElement {
  const video = document.createElement("video");
  let currentTime = at.currentTime;
  Object.defineProperty(video, "currentTime", {
    get: () => currentTime,
    set: (to: number) => {
      currentTime = to;
    },
    configurable: true,
  });
  Object.defineProperty(video, "readyState", { value: at.readyState, configurable: true });
  Object.defineProperty(video, "paused", { value: at.isPaused ?? false, configurable: true });
  Object.defineProperty(video, "duration", { value: 7200, configurable: true });
  Object.defineProperty(video, "buffered", {
    value: {
      length: buffered.length,
      start: (index: number) => buffered[index]?.[0] ?? 0,
      end: (index: number) => buffered[index]?.[1] ?? 0,
    },
    configurable: true,
  });
  return video;
}

describe("the playback asked for again, readied out of sight (play-handover.ts)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The test iPhone on staging, 2026-12-11: the next loaded from nothing, a black picture for 1.1 s.
  it("takes over only once it holds the film from where the one on screen stands, a second on", () => {
    const outgoing = videoAt({ currentTime: 1976.2, readyState: 4 });
    expect(isReadyToTakeOver(videoAt({ currentTime: 1974, readyState: 1 }), outgoing)).toBe(false);
    const short = videoAt({ currentTime: 1974, readyState: 4 }, [[1974, 1976.9]]);
    expect(isReadyToTakeOver(short, outgoing)).toBe(false);
    const behind = videoAt({ currentTime: 1977, readyState: 4 }, [[1977, 1990]]);
    expect(isReadyToTakeOver(behind, outgoing)).toBe(false);
    const holding = videoAt({ currentTime: 1974, readyState: 4 }, [[1974, 1980]]);
    expect(isReadyToTakeOver(holding, outgoing)).toBe(true);
  });

  it("takes over at once from one that shows no picture to keep", () => {
    const outgoing = videoAt({ currentTime: 0, readyState: 0, isPaused: true });
    expect(isReadyToTakeOver(videoAt({ currentTime: 0, readyState: 0 }), outgoing)).toBe(true);
  });

  it("is sought to where the one on screen stands, which is paused before it plays: never two sounds", () => {
    const steps: string[] = [];
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      steps.push(`play ${this.dataset["name"] ?? ""}`);
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      steps.push(`pause ${this.dataset["name"] ?? ""}`);
    });
    const outgoing = videoAt({ currentTime: 1976.2, readyState: 4 });
    outgoing.dataset["name"] = "outgoing";
    outgoing.volume = 0.4;
    const incoming = videoAt({ currentTime: 1974, readyState: 4 }, [[1974, 1980]]);
    incoming.dataset["name"] = "incoming";
    const done = vi.fn();
    handOver(incoming, outgoing, () => {
      steps.push("done");
      done();
    });
    expect(incoming.currentTime).toBe(1976.2);
    expect(incoming.volume).toBe(0.4);
    expect(steps).toEqual([]); // the one on screen plays on until the seek ends
    incoming.dispatchEvent(new Event("seeked"));
    expect(steps).toEqual(["pause outgoing", "play incoming", "done"]);
  });

  /** Records, as the one on screen is paused, where each clock stands: the place taken over at. */
  function placeTakenOver(incoming: HTMLMediaElement, outgoing: HTMLMediaElement): number[] {
    const at: number[] = [];
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
      at.push(outgoing.currentTime, incoming.currentTime);
    });
    return at;
  }

  // The Pixel 3a on staging, 2026-12-11: the seek ended 0.4 s on, the one on screen playing on, and
  // the film replayed 384.69 → 384.29 s.
  it("replays no more than the bound while playing, its seek ending late as the one on screen runs on", () => {
    const outgoing = videoAt({ currentTime: 384.69, readyState: 4 });
    const incoming = videoAt({ currentTime: 380, readyState: 4 }, [[380, 390]]);
    const at = placeTakenOver(incoming, outgoing);
    const done = vi.fn();
    handOver(incoming, outgoing, done);
    outgoing.currentTime += 0.4; // the seek takes 0.4 s, the one on screen playing
    incoming.dispatchEvent(new Event("seeked"));
    expect(done).not.toHaveBeenCalled(); // 0.4 s behind: sought again, the one on screen shown
    outgoing.currentTime += 0.4;
    incoming.dispatchEvent(new Event("seeked"));
    expect(done).not.toHaveBeenCalled(); // ahead: it waits for the one on screen to get there
    outgoing.currentTime = incoming.currentTime;
    outgoing.dispatchEvent(new Event("timeupdate"));
    expect(done).toHaveBeenCalledOnce();
    const [outgoingAt = 0, incomingAt = 0] = at;
    expect(outgoingAt - incomingAt).toBeCloseTo(0, 6);
  });

  // A device that levels by its video's own volume (D436): the volume of the one on screen holds its
  // levelling's lowering, which is not the person's to carry to the next, levelled anew.
  it("gives the next the volume the person set, not the lowering of the one on screen's levelling", () => {
    const outgoing = videoAt({ currentTime: 300, readyState: 4 });
    outgoing.volume = 0.8;
    levelByVolume(outgoing, -6);
    const incoming = videoAt({ currentTime: 290, readyState: 4 }, [[290, 310]]);
    handOver(incoming, outgoing, vi.fn()); // the next's sound comes levelled: nothing to lower
    // The play report names the player as what set it, not the viewer (D898 §3).
    expect(soundChangeCauseOf(incoming)).toBe("player");
    expect(heardVolumeOf(incoming)).toBeCloseTo(0.8, 6);
    expect(incoming.volume).toBeCloseTo(0.8, 6);
  });

  /** Holds each animation frame asked for, to be run by the test: the frames that pass. */
  function heldFrames(): { run: () => void } {
    const asked: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      asked.push(callback);
      return asked.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    return {
      run: () => {
        for (const callback of asked.splice(0)) {
          callback(0);
        }
      },
    };
  }

  // Safari 26.6 on a Mac, the owner, 2026-12-11: every ask while playing stepped the film back about
  // 0.2 s at the swap, the sound heard twice ("a blip in the sound").
  it("never steps the film back: ahead as its seek ends, it waits out of sight for the one on screen", () => {
    const frames = heldFrames();
    const outgoing = videoAt({ currentTime: 1656, readyState: 4 });
    const incoming = videoAt({ currentTime: 1650, readyState: 4 }, [[1650, 1670]]);
    const at = placeTakenOver(incoming, outgoing);
    const done = vi.fn();
    handOver(incoming, outgoing, done);
    outgoing.currentTime += 0.07; // the seek ends a little late: behind, sought again ahead
    incoming.dispatchEvent(new Event("seeked"));
    expect(done).not.toHaveBeenCalled();
    expect(incoming.currentTime).toBeGreaterThan(outgoing.currentTime);
    outgoing.currentTime += 0.05; // a quicker seek: it ends ahead
    incoming.dispatchEvent(new Event("seeked"));
    expect(done).not.toHaveBeenCalled(); // the one on screen not there yet: no step back
    for (let frame = 0; frame < 20 && done.mock.calls.length === 0; frame += 1) {
      outgoing.currentTime += 1 / 60;
      frames.run();
    }
    expect(done).toHaveBeenCalledOnce();
    const [outgoingAt = 0, incomingAt = 0] = at;
    expect(outgoingAt).toBeGreaterThanOrEqual(incomingAt); // never replayed
    expect(outgoingAt - incomingAt).toBeLessThan(1 / 60); // nor skipped more than a frame
  });

  it("is sought to where the one on screen stands as it is paused while the next waits", () => {
    heldFrames();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play");
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const paused = { is: false };
    const outgoing = videoAt({ currentTime: 700, readyState: 4 });
    Object.defineProperty(outgoing, "paused", { get: () => paused.is, configurable: true });
    const incoming = videoAt({ currentTime: 690, readyState: 4 }, [[690, 710]]);
    const done = vi.fn();
    handOver(incoming, outgoing, done);
    outgoing.currentTime += 0.3;
    incoming.dispatchEvent(new Event("seeked")); // behind: sought again ahead
    incoming.dispatchEvent(new Event("seeked")); // ahead: waits
    expect(done).not.toHaveBeenCalled();
    paused.is = true;
    outgoing.dispatchEvent(new Event("pause"));
    expect(incoming.currentTime).toBe(outgoing.currentTime);
    incoming.dispatchEvent(new Event("seeked"));
    expect(play).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledOnce();
  });

  it("takes over after its last seek however far behind, never seeking for ever", () => {
    const outgoing = videoAt({ currentTime: 455.92, readyState: 4 });
    const incoming = videoAt({ currentTime: 450, readyState: 4 }, [[450, 470]]);
    placeTakenOver(incoming, outgoing);
    const done = vi.fn();
    handOver(incoming, outgoing, done);
    for (let seek = 1; seek <= handOverSeeks; seek += 1) {
      expect(done).not.toHaveBeenCalled();
      outgoing.currentTime += 0.4 * seek; // each seek slower than the last
      incoming.dispatchEvent(new Event("seeked"));
    }
    expect(done).toHaveBeenCalledOnce();
  });

  it("stays paused where the one on screen was paused", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play");
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const outgoing = videoAt({ currentTime: 600, readyState: 4, isPaused: true });
    const incoming = videoAt({ currentTime: 598, readyState: 4 }, [[598, 610]]);
    const done = vi.fn();
    handOver(incoming, outgoing, done);
    incoming.dispatchEvent(new Event("seeked"));
    expect(incoming.currentTime).toBe(600);
    expect(play).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledOnce();
  });
});

describe("what the Play page shows as it asks again (play-opened.ts)", () => {
  const playing = directDecision({ mediaToken: "old" });
  const seenPlaying: Seen = {
    session: undefined,
    opened: { state: "loaded", value: { decision: playing } },
    held: undefined,
    outgoing: undefined,
    keptAcrossTheAsk: undefined,
    refusal: undefined,
  };
  const never = (): boolean => false;
  const handing = { isStartPaused: never, keptAtTheAsk: undefined };

  it("keeps what plays on screen while the next is asked for, opened and readied, until it takes over", () => {
    const asking = seenAfter(seenPlaying, { phase: "asking" }, handing);
    expect(asking.outgoing?.decision.mediaToken).toBe("old");
    const next = directDecision({ mediaToken: "new" });
    const opened = seenAfter(
      asking,
      { phase: "playing", decision: next, startPositionMs: 0 } as never,
      handing,
    );
    expect(opened.outgoing?.decision.mediaToken).toBe("old");
    expect(handedOverTo(opened, "other").outgoing?.decision.mediaToken).toBe("old");
    expect(handedOverTo(opened, "new").outgoing).toBeUndefined();
  });

  it("keeps it on screen when the ask fails, the failure told", () => {
    const asking = seenAfter(seenPlaying, { phase: "asking" }, handing);
    const failed = seenAfter(asking, { phase: "notStarted", cause: new Error("no") }, handing);
    expect(failed.opened.state).toBe("failed");
    expect(failed.outgoing?.decision.mediaToken).toBe("old");
  });

  it("shows nothing while the first is asked for", () => {
    const first = { ...seenPlaying, opened: { state: "loading" } } as const;
    expect(seenAfter(first, { phase: "asking" }, handing).outgoing).toBeUndefined();
  });

  // The video on screen in iOS's own full screen (videoKeptAcrossTheAsk): the owner, 2026-12-11,
  // "Yes, build both".
  it("takes what plays down as it asks again in the video on screen, kept for the next", () => {
    const video = document.createElement("video");
    const asking = seenAfter(
      seenPlaying,
      { phase: "asking" },
      { isStartPaused: never, keptAtTheAsk: video },
    );
    expect(asking.outgoing).toBeUndefined();
    expect(asking.opened.state).toBe("loading");
    expect(asking.held).toBeUndefined();
    expect(asking.keptAcrossTheAsk).toBe(video);
    expect(seenAfter(asking, { phase: "asking" }, handing).keptAcrossTheAsk).toBeUndefined();
  });
});
