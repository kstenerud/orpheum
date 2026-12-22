// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { everyRight, noRight } from "./together.ts";
import { scrubPauseWindowMs } from "./together-follow.ts";
import { refillAheadMs } from "./together-media.ts";
import {
  catchUpSeekEvent,
  groupJumpedEvent,
  holdLoadingEvent,
  loadingHoldOf,
  playerLoadedChunkEvent,
} from "./together-player-events.ts";
import { Refill } from "./together-refill.ts";
import { readyAheadOfNextChunkPercent, tellNextChunkLoadMs } from "./ready-ahead.ts";
import type { PlayerNote } from "./together-notes.ts";
import {
  FakeMedia,
  fakeConnection,
  paused,
  followGroup,
  stopEveryFollower,
} from "./test-follow.ts";

let monotonicNowMs = 0;
const monotonicMs = (): number => monotonicNowMs;

beforeEach(() => {
  vi.useFakeTimers();
  monotonicNowMs = 0;
});

afterEach(() => {
  stopEveryFollower();
  vi.useRealTimers();
});

/**
 * A video at 60 s, with aheadMs of film loaded there, able to play it; its player expecting its next
 * chunk to take nextChunkLoadMs to load, where given.
 */
function loadedAhead(aheadMs: number, nextChunkLoadMs?: number): FakeMedia {
  const media = new FakeMedia();
  media.currentTime = 60;
  media.loaded = [[59, 60 + aheadMs / 1000]];
  if (nextChunkLoadMs !== undefined) {
    tellNextChunkLoadMs(media, () => ({ loadMs: nextChunkLoadMs, from: "confident" }));
  }
  return media;
}

/** A chunk of picture of 10 s that took 3 s to load. */
const pictureChunk = {
  track: "video",
  loadMs: 3000,
  filmMs: 10_000,
  loadedKbps: 11_000,
  qualityKbps: 36_208,
} as const;

describe("when a player is ready again (seek-resync-2026-10-12.md)", () => {
  it("is ready after a seek once what it loaded outlasts its next chunk's load, by the margin (the owner, 2026-10-28)", () => {
    const refill = new Refill();
    refill.chunkLoaded(pictureChunk);
    refill.heard("seeking", loadedAhead(0));
    const readyOnMs = (2000 * readyAheadOfNextChunkPercent) / 100;
    expect(refill.isShort(loadedAhead(readyOnMs - 100, 2000))).toBe(true);
    expect(refill.isShort(loadedAhead(readyOnMs, 2000))).toBe(false);
    // The resumed shape: 1.57 s loaded, its next chunk 2.3 s away.
    expect(refill.isShort(loadedAhead(1570, 2300))).toBe(true);
  });

  it("is ready after a stall or a catch-up's seek by the seek's rule where its link keeps up (D414 §2)", () => {
    const readyOnMs = (2000 * readyAheadOfNextChunkPercent) / 100;
    const stalled = new Refill();
    stalled.chunkLoaded(pictureChunk);
    stalled.heard("waiting", loadedAhead(0));
    expect(stalled.isShort(loadedAhead(readyOnMs - 100, 2000))).toBe(true);
    expect(stalled.isShort(loadedAhead(readyOnMs, 2000))).toBe(false);

    const caughtUp = new Refill();
    caughtUp.chunkLoaded(pictureChunk);
    caughtUp.sought("catchUp");
    caughtUp.heard("seeking", loadedAhead(0));
    expect(caughtUp.isShort(loadedAhead(readyOnMs - 100, 2000))).toBe(true);
    expect(caughtUp.isShort(loadedAhead(readyOnMs, 2000))).toBe(false);
  });

  it("needs ten seconds after a stall or a seek whose player cannot say how long its next chunk takes", () => {
    const stalled = new Refill();
    stalled.heard("waiting", loadedAhead(0));
    expect(stalled.isShort(loadedAhead(refillAheadMs - 100))).toBe(true);
    expect(stalled.isShort(loadedAhead(refillAheadMs))).toBe(false);

    const unmeasured = new Refill();
    unmeasured.heard("seeking", loadedAhead(0));
    expect(unmeasured.isShort(loadedAhead(refillAheadMs - 100))).toBe(true);
    expect(unmeasured.isShort(loadedAhead(refillAheadMs))).toBe(false);
  });

  it("needs a minute's run after a stall where the link is slower than the lowest quality, within what it loads ahead (D414 §2)", () => {
    /** At 60 s with aheadMs loaded, its next chunk 2 s of film taking loadMs, of the lowest quality or not. */
    const nextChunk = (
      aheadMs: number,
      loadMs: number,
      more: { readonly isLowestQuality: boolean; readonly loadsAheadAtMostMs?: number },
    ): FakeMedia => {
      const media = loadedAhead(aheadMs);
      tellNextChunkLoadMs(media, () => ({ loadMs, from: "confident", filmMs: 2000, ...more }));
      return media;
    };
    const lowest = { isLowestQuality: true } as const;
    const stalled = new Refill();
    stalled.heard("waiting", loadedAhead(0));
    // The link carries 0.8 of the lowest quality, 2.5 s for 2 s of film: the seek's rule asks 3.75 s
    // and plays a chunk or two before the next stall; a minute's run asks 60 × 0.2 = 12 s.
    expect(stalled.isShort(nextChunk(11_900, 2500, lowest))).toBe(true);
    expect(stalled.isShort(nextChunk(12_000, 2500, lowest))).toBe(false);
    // At half of it, 30 s, but no more than the 20 s its player loads ahead.
    const capped = { isLowestQuality: true, loadsAheadAtMostMs: 20_000 } as const;
    expect(stalled.isShort(nextChunk(19_900, 4000, capped))).toBe(true);
    expect(stalled.isShort(nextChunk(20_000, 4000, capped))).toBe(false);
    // A link that keeps up with it, or a quality above the lowest, which the controller steps down
    // from: the seek's rule, 150% of the load.
    expect(stalled.isShort(nextChunk(1500, 1000, lowest))).toBe(false);
    expect(stalled.isShort(nextChunk(3750, 2500, { isLowestQuality: false }))).toBe(false);
  });

  it("waits for whole milliseconds, never above what its player loads ahead (the owner's skip forward on a Chromecast, 2026-11-26)", () => {
    // 3.42 s × 1000 in floating point: the core reads whole ms and closed the connection on this.
    const loadsAheadAtMostMs = 3420.000000000016;
    const unmeasured = loadedAhead(0);
    tellNextChunkLoadMs(unmeasured, () => ({ loadsAheadAtMostMs }));
    const sought = new Refill();
    sought.heard("seeking", unmeasured);
    expect(sought.readyOnMs(unmeasured)).toBe(3420);

    const measured = loadedAhead(0);
    tellNextChunkLoadMs(measured, () => ({
      loadMs: 4000,
      from: "confident",
      filmMs: 2000,
      isLowestQuality: true,
      loadsAheadAtMostMs,
    }));
    expect(sought.readyOnMs(measured)).toBe(3420);
    const stalled = new Refill();
    stalled.heard("waiting", measured);
    expect(stalled.readyOnMs(measured)).toBe(3420);
  });
});

describe("holding its loading while its group waits (the owner's jumps, 2026-10-12)", () => {
  it("holds once ready while the group waits, and lets it go on as the group plays or it stops", () => {
    const media = new FakeMedia();
    const holds: (boolean | undefined)[] = [];
    media.addEventListener(holdLoadingEvent, (event) => holds.push(loadingHoldOf(event)?.isHeld));
    const { connection, setGroup, notes } = fakeConnection(paused);
    const stop = followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    expect(holds).toEqual([]); // paused, not waiting
    setGroup({ ...paused, state: "waiting" }, 0);
    expect(holds).toEqual([true]);
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    expect(holds).toEqual([true, false]);
    setGroup({ ...paused, state: "waiting" }, 1000);
    stop();
    expect(holds).toEqual([true, false, true, false]);
    // Each told to the server's log too (the owner, 2026-10-12: "add the logging first").
    expect(notes.filter((note) => note.kind === "loadHeld")).toEqual([
      { kind: "loadHeld", why: "held" },
      { kind: "loadHeld", why: "goesOn" },
      { kind: "loadHeld", why: "held" },
      { kind: "loadHeld", why: "goesOn" },
    ]);
  });
});

describe("which ready rule a player says it is ready by (the owner, 2026-10-12)", () => {
  it("tells the group how much film it is ready on and how fast its last chunk loaded", () => {
    const media = new FakeMedia();
    const { connection, reports } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.dispatchEvent(
      new CustomEvent(playerLoadedChunkEvent, {
        detail: {
          track: "video",
          loadMs: 3000,
          filmMs: 10_200,
          loadedKbps: 11_000,
          qualityKbps: 36_208,
        },
      }),
    );
    tellNextChunkLoadMs(media, () => ({ loadMs: 2000, from: "confident" }));
    media.fire("seeking");
    connection.reportState();
    expect(reports.at(-1)).toMatchObject({
      readyOnMs: (2000 * readyAheadOfNextChunkPercent) / 100,
      loadsFaster: 3.4,
    });
  });
});

describe("a group that seeks again while a player still loads (the owner's jumps, 2026-10-12)", () => {
  it("follows the group's new place at once, not once its last seek has loaded", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    setGroup({ ...paused, state: "waiting", positionMs: 3_501_848 }, 0);
    media.seeking = true; // its chunk there is not made yet
    setGroup({ ...paused, state: "waiting", positionMs: 5_372_332 }, 0);
    const holds = notes.filter((note) => note.kind === "sought" && note.why === "hold");
    expect(holds.map((note) => (note.kind === "sought" ? note.toMs : 0))).toEqual([
      60_000, 3_501_848, 5_372_332,
    ]);
    setGroup({ ...paused, state: "waiting", positionMs: 5_373_000 }, 0); // still loading, as near
    expect(notes.filter((note) => note.kind === "sought")).toHaveLength(3);
  });
});

describe("a catch-up's seek, which is no jump (D250 §5, D284 §2)", () => {
  it("is told to its player just before it seeks, so its requests do not say a seek took it there", () => {
    const media = new FakeMedia();
    media.currentTime = 100;
    const { connection } = fakeConnection({
      ...paused,
      state: "playing",
      positionMs: 100_000,
    });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    monotonicNowMs = 1000;
    media.currentTime = 101;
    media.fire("progress");
    media.currentTime = 50; // a stall the group played on through
    media.fire("waiting");
    expect(media.dispatched).toContain(catchUpSeekEvent);
    expect(media.currentTime).toBe(101); // it jumped to the group, which measured no lead yet
  });
});

describe("telling its player of the group's jumps (D286 §3)", () => {
  it("tells each jump once, and nothing else", () => {
    const media = new FakeMedia();
    const { connection, setGroup } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    const jumps = (): number =>
      media.dispatched.filter((event) => event === groupJumpedEvent).length;
    setGroup(
      { ...paused, state: "waiting", event: "seeked", seekedFromMs: 60_000, positionMs: 900_000 },
      0,
    );
    vi.advanceTimersByTime(3000);
    expect(jumps()).toBe(1);
    setGroup({ ...paused, state: "playing", event: "leaderPlays", positionMs: 900_000 }, 0);
    setGroup(
      { ...paused, state: "waiting", event: "seeked", seekedFromMs: 902_000, positionMs: 40_000 },
      0,
    );
    expect(jumps()).toBe(2);
  });
});

describe("a player that may seek, joining a group already playing (the owner's test, 2026-10-12)", () => {
  it("sends no jump it makes as it loads, before it is once in step, and its person's after", () => {
    const media = new FakeMedia();
    const { connection, setGroup, commands } = fakeConnection({
      ...paused,
      state: "playing",
      positionMs: 5_424_000,
    });
    media.readyState = 0; // nothing loaded yet: the follower moves nothing
    followGroup(media, connection, { fileId: 5, leads: everyRight, monotonicMs });
    media.readyState = 4;
    media.currentTime = 5416.678; // where its player put itself as it loaded
    media.fire("seeking");
    vi.advanceTimersByTime(scrubPauseWindowMs);
    expect(commands).toEqual([]);
    setGroup({ ...paused, state: "paused", positionMs: 5_416_678 }, 0); // held where it is: in step
    media.fire("seeking"); // the browser tells of the follower's own seeks so far
    media.fire("seeked");
    media.currentTime = 5800;
    media.fire("seeking");
    vi.advanceTimersByTime(scrubPauseWindowMs); // a drag's last seek is the one sent
    expect(commands).toEqual([{ command: "seek", positionMs: 5_800_000 }]);
  });
});

describe("a hole in what a player held for its group's wait loaded (the owner's cast, 2026-10-28)", () => {
  /** Whether a player held at 1549.673 s after a seek, loaded to 1554.72 s past a hole of holeSeconds, is ready. */
  function isReadyAcross(holeSeconds: number): boolean {
    const media = new FakeMedia();
    media.currentTime = 1549.673;
    media.loaded = [
      [1547.76, 1551.21],
      [1551.21 + holeSeconds, 1554.72],
    ];
    // Its next chunk 2 s away: ready on 3 s ahead, more than it loaded before the hole.
    tellNextChunkLoadMs(media, () => ({ loadMs: 2000, from: "confident" }));
    const { connection, reports } = fakeConnection({
      ...paused,
      state: "waiting",
      event: "seeked",
      positionMs: 1_549_673,
    });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.dispatchEvent(
      new CustomEvent(playerLoadedChunkEvent, {
        detail: {
          track: "video",
          loadMs: 649,
          filmMs: 2753,
          loadedKbps: 10_595,
          qualityKbps: 13_758,
        },
      }),
    );
    media.fire("seeking");
    media.fire("seeked");
    connection.reportState();
    return reports.at(-1)?.isBuffering === false;
  }

  it("is ready across a hole as narrow as a playing player steps over, which a paused one never does", () => {
    // Firefox on a Mac, cast to, held paused at 1549.673 s with a hole of 60 ms in its sound 1.5 s on,
    // said it buffered as long as it was held, and its group waited on it for good.
    expect(isReadyAcross(0.06)).toBe(true);
  });

  it("is not ready across a wider hole, which would stall it as it plays", () => {
    expect(isReadyAcross(0.5)).toBe(false);
  });

  it("says once for each wait it holds up what holds it, so one held for good says why", () => {
    const media = new FakeMedia();
    media.currentTime = 60;
    media.loaded = [
      [59, 60.5],
      [61, 80],
    ];
    const waiting = { ...paused, state: "waiting", event: "seeked" } as const;
    const { connection, setGroup, notes } = fakeConnection(waiting);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.fire("seeking");
    media.fire("seeked");
    connection.reportState();
    connection.reportState();
    const said = (): PlayerNote[] => notes.filter((note) => note.kind === "buffering");
    expect(said()).toEqual([
      {
        kind: "buffering",
        why: "seeking",
        positionMs: 60_000,
        readyState: 4,
        rate: 1,
        loadedAheadMs: 500,
      },
    ]);
    setGroup({ ...waiting, seekedFromMs: 60_000 }, 0); // the group's next wait
    connection.reportState();
    expect(said()).toHaveLength(2);
  });
});
