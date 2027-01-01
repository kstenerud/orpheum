// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { everyRight, noRight, startingTuning, type GroupView } from "./together.ts";
import type { GroupCommand, PlayerNote } from "./together-connection.ts";
import {
  aimAheadAtMostMs,
  checkDriftEveryMs,
  loadedCatchUpLeadMs,
  scrubPauseWindowMs,
  playerLoadsAheadMs,
  waitAheadAtMostMs,
} from "./together-follow.ts";
import {
  catchUpSeekEvent,
  fellBehindEvent,
  playerLoadedChunkEvent,
  playerMovedSoundEvent,
  playerSwitchedQualityEvent,
  qualitySwitchedTextMost,
  type ChunkLoaded,
  type QualitySwitched,
  type SoundMoved,
} from "./together-player-events.ts";
import { nudgeForMs } from "./together-drift.ts";
import { refillAheadMs } from "./together-media.ts";
import {
  FakeMedia,
  fakeConnection,
  paused,
  followGroup,
  stopEveryFollower,
} from "./test-follow.ts";

/**
 * A player in step with a group playing from 100 s that has measured its link loading half a
 * second of film each second, and then falls 54 s behind: its catch-up jump, made at 4 s. A
 * viewer's, or the host's when isLeading.
 */
function fallenBehindOnAHalfSpeedLink(isLeading = false): {
  media: FakeMedia;
  setGroup: (next: GroupView, receivedMonoMs: number, placedByRttMs?: number) => void;
  commands: GroupCommand[];
} {
  const media = new FakeMedia();
  media.currentTime = 100;
  media.loaded = [[0, 105]];
  const { connection, setGroup, commands } = fakeConnection({
    ...paused,
    state: "playing",
    positionMs: 100_000,
  });
  followGroup(media, connection, {
    fileId: 5,
    leads: isLeading ? everyRight : noRight,
    monotonicMs,
  });
  for (let nowMonoMs = 1000; nowMonoMs <= 4000; nowMonoMs += 1000) {
    monotonicNowMs = nowMonoMs;
    media.currentTime = 100 + nowMonoMs / 1000;
    media.loaded = [[0, 105 + (0.5 * nowMonoMs) / 1000]];
    media.fire("progress");
  }
  media.currentTime = 50; // a stall the group played on through
  media.fire("waiting");
  return { media, setGroup, commands };
}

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

describe("a player following its group", () => {
  it("waits paused at the group's position, and plays in step once the group plays", () => {
    const media = new FakeMedia();
    const { connection, setGroup } = fakeConnection(paused);
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.paused).toBe(true);
    expect(media.currentTime).toBe(60);
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    expect(media.paused).toBe(false);
    monotonicNowMs = 1000 + checkDriftEveryMs;
    // The element did not move on: a second behind, it is nudged faster.
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.playbackRate).toBeGreaterThan(1);
  });

  it("tells the server, for its log, each seek and nudge it makes and why, and what its player loads", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(notes).toEqual([{ kind: "sought", positionMs: 0, toMs: 60_000, why: "hold" }]);
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    monotonicNowMs = 1000 + checkDriftEveryMs;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(notes.at(-1)).toEqual({
      kind: "nudged",
      positionMs: 60_000,
      driftMs: 1000,
      rate: media.playbackRate,
      returnCostMs: 0, // a player that has not gone back to the group's rate has learned nothing
    });
    const loaded: ChunkLoaded = {
      track: "video",
      loadMs: 2000,
      loadedKbps: 2400,
      qualityKbps: 1200,
      filmMs: 10_000,
    };
    media.dispatchEvent(new CustomEvent(playerLoadedChunkEvent, { detail: loaded }));
    // With why its controller chose it, and the link's samples then (staging, Aegis, 2026-10-28).
    const switched: QualitySwitched = {
      qualityKbps: 800,
      linkEstimateKbps: 2500,
      fromQualityKbps: 1200,
      why: "gave up a chunk of 2: 0 B in 2004 ms; confident 69 kb/s (mean 69, error 0%, 5 samples)",
      linkSamples: "samples 2 1B 2004ms fb2004ms",
    };
    media.dispatchEvent(new CustomEvent(playerSwitchedQualityEvent, { detail: switched }));
    expect(notes.slice(-2)).toEqual([
      { kind: "chunkLoaded", ...loaded },
      { kind: "qualitySwitched", ...switched },
    ]);
    // The first quality played is no switch: it has none it came from.
    const first: QualitySwitched = { qualityKbps: 15_635, linkEstimateKbps: undefined };
    media.dispatchEvent(new CustomEvent(playerSwitchedQualityEvent, { detail: first }));
    expect(notes.at(-1)).toEqual({ kind: "qualitySwitched", ...first });
    // A why or samples longer than the server takes is cut to what it takes, not refused there.
    const long = "x".repeat(qualitySwitchedTextMost + 1);
    media.dispatchEvent(
      new CustomEvent(playerSwitchedQualityEvent, {
        detail: { ...first, why: long, linkSamples: long },
      }),
    );
    expect(notes.at(-1)).toEqual({
      kind: "qualitySwitched",
      ...first,
      why: long.slice(0, qualitySwitchedTextMost),
      linkSamples: long.slice(0, qualitySwitchedTextMost),
    });
    // The bound counts characters, as the server's does: one outside the basic plane is one, and
    // is never cut in half.
    const faces = "😀".repeat(qualitySwitchedTextMost + 1);
    media.dispatchEvent(
      new CustomEvent(playerSwitchedQualityEvent, {
        detail: { ...first, why: faces, linkSamples: faces },
      }),
    );
    expect(notes.at(-1)).toEqual({
      kind: "qualitySwitched",
      ...first,
      why: "😀".repeat(qualitySwitchedTextMost),
      linkSamples: "😀".repeat(qualitySwitchedTextMost),
    });
  });

  it("tells the server, for its log, each move of its sound, from where to where, why, and whether it threw the sound away", () => {
    const media = new FakeMedia();
    const { connection, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    const measured: SoundMoved = {
      earlierFromMs: 331,
      earlierMs: 420,
      why: "measured",
      latencyMs: 420,
      isFlushed: true,
      fromWhy: "measured",
      rememberedMs: 339,
    };
    media.dispatchEvent(new CustomEvent(playerMovedSoundEvent, { detail: measured }));
    expect(notes.at(-1)).toEqual({ kind: "soundMoved", ...measured });
    const remembered: SoundMoved = {
      earlierFromMs: 0,
      earlierMs: 331,
      why: "remembered",
      isFlushed: false,
    };
    media.dispatchEvent(new CustomEvent(playerMovedSoundEvent, { detail: remembered }));
    expect(notes.at(-1)).toEqual({ kind: "soundMoved", ...remembered });
    const before = notes.length;
    media.dispatchEvent(
      new CustomEvent(playerMovedSoundEvent, { detail: { ...remembered, why: "guessed" } }),
    );
    expect(notes).toHaveLength(before);
    media.dispatchEvent(
      new CustomEvent(playerMovedSoundEvent, { detail: { ...measured, fromWhy: "guessed" } }),
    );
    expect(notes).toHaveLength(before);
  });

  it("nudges no player stalled and refilling, whose position does not move, until it has refilled", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.fire("seeked");
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    media.loaded = [[60, 60.5]]; // it stalls with half a second loaded
    media.fire("waiting");
    monotonicNowMs = 1000 + checkDriftEveryMs;
    vi.advanceTimersByTime(checkDriftEveryMs); // a second behind, stalled
    expect(media.playbackRate).toBe(1);
    expect(notes.filter((note) => note.kind === "nudged")).toEqual([]);
    media.loaded = [[60, 75]]; // refilled
    media.fire("progress");
    monotonicNowMs = 1000 + 2 * checkDriftEveryMs;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.playbackRate).toBeCloseTo(1.1);
  });

  it("nudges a player once it has refilled, though no event of its player says so (the play-on test, 2026-12-01)", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.fire("seeked");
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    media.loaded = [[60, 60.5]]; // the next episode begins with half a second loaded
    media.fire("waiting");
    // The rest of the film loads, and a browser playing a short film says nothing more of it: no
    // progress, no canplay. Its next check finds it a second behind.
    media.loaded = [[60, 75]];
    monotonicNowMs = 1000 + checkDriftEveryMs;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.playbackRate).toBeCloseTo(1.1);
    expect(notes.filter((note) => note.kind === "nudged")).toHaveLength(1);
  });

  it("reads no drift for the tuning's settling time after it starts playing or changes its rate, as Safari's position stands still then (D250 §7)", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    const settleMs = startingTuning.settleAfterChangeMs;
    const nudges = (): PlayerNote[] => notes.filter((note) => note.kind === "nudged");
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    monotonicNowMs = 2000; // it starts playing a second late: its position has not moved yet
    media.fire("playing");
    monotonicNowMs = 2000 + settleMs - 1;
    media.fire("canplay");
    expect(nudges()).toEqual([]);
    monotonicNowMs = 2000 + settleMs;
    media.fire("canplay");
    expect(media.playbackRate).toBeCloseTo(1.1);
    // The nudge ends in step, and the rate goes back to the group's: a stale reading just after is
    // not taken for drift.
    const backAtMs = 2000 + settleMs + nudgeForMs;
    monotonicNowMs = backAtMs;
    media.currentTime = (60_000 + backAtMs - 1000) / 1000;
    media.fire("canplay");
    expect(media.playbackRate).toBe(1);
    monotonicNowMs = backAtMs + settleMs - 1;
    media.currentTime -= 1;
    media.fire("canplay");
    expect(nudges()).toHaveLength(1);
    monotonicNowMs = backAtMs + settleMs;
    media.fire("canplay");
    expect(nudges()).toHaveLength(2);
  });

  it("reads no drift for the settling time after a seek it made lands", () => {
    const media = new FakeMedia();
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    monotonicNowMs = 3000;
    media.fire("seeked"); // two seconds behind just as a seek lands
    expect(notes.filter((note) => note.kind === "nudged")).toEqual([]);
    monotonicNowMs = 3000 + startingTuning.settleAfterChangeMs;
    media.fire("canplay");
    expect(notes.filter((note) => note.kind === "nudged")).toHaveLength(1);
  });

  it("keeps a nudged player's pitch, or not, as the tuning says (D250 §7)", () => {
    for (const shouldNudgeKeepPitch of [true, false]) {
      const media = new FakeMedia();
      media.preservesPitch = !shouldNudgeKeepPitch;
      const { connection, setGroup } = fakeConnection(paused, {
        ...startingTuning,
        shouldNudgeKeepPitch,
      });
      followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
      monotonicNowMs = 1000;
      setGroup({ ...paused, state: "playing" }, 1000);
      monotonicNowMs = 2000;
      media.fire("canplay");
      expect(media.playbackRate).toBeCloseTo(1.1);
      expect(media.preservesPitch).toBe(shouldNudgeKeepPitch);
    }
  });

  it("takes the group's message as half the shortest round trip old, so it plays where the group is now (D66)", () => {
    const media = new FakeMedia();
    // A round trip of 2 s: the group message took 1 s to come, and the group has played on.
    const { connection, setGroup, notes } = fakeConnection(paused, startingTuning, 2000);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.currentTime = 61; // where the group is, a second after it was sent
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    expect(notes.filter((note) => note.kind === "nudged" || note.kind === "sought")).toEqual([
      { kind: "sought", positionMs: 0, toMs: 60_000, why: "hold" },
    ]);
    expect(media.playbackRate).toBe(1);
  });

  it("takes a group placed by a pong as half that pong's round trip old, not the shortest's (D264)", () => {
    const media = new FakeMedia();
    // The shortest round trip was 200 ms, but the pong that placed the group took 2 s.
    const { connection, setGroup, notes } = fakeConnection(paused, startingTuning, 200);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.currentTime = 61; // where the group is, a second after the pong said 60 s
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000, 2000);
    expect(notes.filter((note) => note.kind === "nudged" || note.kind === "sought")).toEqual([
      { kind: "sought", positionMs: 0, toMs: 60_000, why: "hold" },
    ]);
    expect(media.playbackRate).toBe(1);
  });

  it("does not follow a group playing another film", () => {
    const media = new FakeMedia();
    const { connection } = fakeConnection({ ...paused, fileId: 6 });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.currentTime).toBe(0);
  });

  it("counts as buffering until it has once been where the group is (D246 §6)", () => {
    const media = new FakeMedia();
    media.readyState = 1;
    const { connection, reports } = fakeConnection(paused);
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(reports.at(-1)?.isBuffering).toBe(true);
    media.readyState = 4;
    media.fire("seeked");
    // Its film said too, by which it contends for its session's lead (D374 §1).
    const ready = {
      fileId: 5,
      positionMs: 60_000,
      isPlaying: false,
      isBuffering: false,
      readyOnMs: 10_000,
      leavesDriftUpToMs: startingTuning.leaveDriftUpToMs,
    };
    expect(reports.at(-1)).toEqual(ready);
  });

  it("after a stall holds the group up until it has loaded enough ahead to play on", () => {
    const media = new FakeMedia();
    const { connection, reports } = fakeConnection(paused);
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    media.fire("seeked"); // caught up where the group is
    expect(reports.at(-1)?.isBuffering).toBe(false);
    media.loaded = [[60, 60.5]];
    media.readyState = 2;
    media.fire("waiting");
    expect(reports.at(-1)?.isBuffering).toBe(true);
    media.loaded = [[60, 61]];
    media.readyState = 3;
    media.fire("canplay");
    expect(reports.at(-1)?.isBuffering).toBe(true);
    const reportsBefore = reports.length;
    media.fire("progress");
    expect(reports).toHaveLength(reportsBefore); // loading that changes nothing tells no one
    media.loaded = [[60, 60 + refillAheadMs / 1000]];
    media.fire("progress");
    expect(reports.at(-1)?.isBuffering).toBe(false);
  });

  it("after a stall is ready held a hair before what it loaded, as it is held at its start (the M4 closing audit)", () => {
    const media = new FakeMedia();
    const { connection, reports } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.fire("seeked");
    media.readyState = 2;
    media.fire("waiting");
    // Its position reads half a millisecond before the start of what it loaded.
    media.currentTime = 60;
    media.loaded = [[60.0005, 60 + refillAheadMs / 1000 + 1]];
    media.readyState = 3;
    media.fire("progress");
    expect(reports.at(-1)?.isBuffering).toBe(false);
  });

  it("after a stall plays on with what it has once the browser stops loading, or the film ends", () => {
    const media = new FakeMedia();
    const { connection, reports } = fakeConnection(paused);
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    media.fire("seeked");
    media.loaded = [[60, 61]];
    media.fire("waiting");
    expect(reports.at(-1)?.isBuffering).toBe(true);
    media.networkState = 1; // NETWORK_IDLE: the browser loads no more while paused
    media.fire("progress");
    expect(reports.at(-1)?.isBuffering).toBe(false);
    media.networkState = 2;
    media.duration = 61;
    media.fire("waiting");
    media.fire("canplay");
    expect(reports.at(-1)?.isBuffering).toBe(false);
  });

  it("tells a waiting group its state each check, so the server can end the wait on time", () => {
    const media = new FakeMedia();
    const { connection, reports, setGroup } = fakeConnection({ ...paused, state: "waiting" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    const reportsBefore = reports.length;
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(reports.length - reportsBefore).toBe(3);
    setGroup({ ...paused, state: "paused" }, 0);
    const reportsPaused = reports.length;
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(reports).toHaveLength(reportsPaused);
  });

  it("corrects nothing while it is still loading, which a correction would only start again", () => {
    const media = new FakeMedia();
    media.readyState = 2;
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    monotonicNowMs = 30_000;
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(media.currentTime).toBe(0);
    expect(media.paused).toBe(false);
  });

  it("waiting, seeks once to the group's position, not again as the browser moves it while it loads", () => {
    const media = new FakeMedia();
    media.readyState = 1;
    const { connection } = fakeConnection({ ...paused, state: "waiting" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.currentTime).toBe(60);
    // The browser's player steps over a gap at the start of what it loads: a little later.
    media.currentTime = 60.4;
    media.readyState = 2;
    media.fire("seeked");
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(media.currentTime).toBe(60.4);
  });

  it("says it fell behind as it seeks to catch up with the group, once it has been in step", () => {
    const media = new FakeMedia();
    media.readyState = 4;
    const { connection, setGroup } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    // Joining a group already playing elsewhere is no falling behind, though it is a catch-up's seek.
    expect(media.dispatched).toEqual([catchUpSeekEvent]);
    media.fire("seeked");
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.dispatched).toEqual([catchUpSeekEvent]);
    setGroup({ ...paused, state: "playing", positionMs: 120_000 }, 0);
    expect(media.dispatched).toEqual([catchUpSeekEvent, fellBehindEvent, catchUpSeekEvent]);
  });

  it("held paused, waits at the start of what it loaded when the group's place falls just before it", () => {
    const media = new FakeMedia();
    media.currentTime = 60;
    media.loaded = [[60.4, 120]]; // a copied picture whose first loaded frame comes a moment late
    media.readyState = 1;
    const { connection, reports } = fakeConnection({ ...paused, state: "waiting" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.currentTime).toBe(60.4);
    media.readyState = 4;
    media.fire("seeked");
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(media.currentTime).toBe(60.4); // held there, not sought back into the gap
    expect(reports.at(-1)?.isBuffering).toBe(false);
  });

  it("held paused past its film's end, as a group's clock runs on a moment, stays at the end and seeks no more", () => {
    const media = new FakeMedia();
    media.duration = 10.083;
    media.currentTime = 10.083;
    media.loaded = [[0, 10.08]];
    media.ended = true;
    // The group paused half a second past the end: each seek there, which the browser keeps at the
    // end, was followed by another, a hundred a second (the browser tier, 2026-10-18).
    const { connection, notes } = fakeConnection({ ...paused, positionMs: 10_608 });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    for (let check = 0; check < 3; check++) {
      media.fire("seeked");
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    expect(media.currentTime).toBe(10.083);
    expect(notes.filter((note) => note.kind === "sought")).toEqual([]);
  });

  it("held paused at the film's start, steps onto its first loaded frame however small the gap", () => {
    const media = new FakeMedia();
    media.currentTime = 0;
    media.loaded = [[0.04, 60.03]]; // a prepared copy's first frame, 40 ms in (staging, 2026-10-06)
    media.readyState = 4;
    const { connection, reports } = fakeConnection({ ...paused, state: "waiting", positionMs: 0 });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.currentTime).toBe(0.04);
    media.fire("seeked");
    vi.advanceTimersByTime(checkDriftEveryMs * 3);
    expect(media.currentTime).toBe(0.04); // held there, not sought back into the gap
    expect(reports.at(-1)?.isBuffering).toBe(false);
  });

  it("catching up on a slow link, jumps ahead by its time to fill 80% of its buffer and waits there", () => {
    const { media } = fallenBehindOnAHalfSpeedLink();
    // 80% of the 30 s it loads ahead is 24 s, which at half a second of film a second takes 48 s:
    // the group, at 104 s, is met at 152 s (D250 §4).
    expect((playerLoadsAheadMs * startingTuning.catchUpBufferPercent) / 100).toBe(24_000);
    expect(media.currentTime).toBe(152);
    media.fire("seeked");
    expect(media.paused).toBe(true);
    monotonicNowMs = 30_000;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.paused).toBe(true); // the group is 22 s away: it waits, loading
    expect(media.currentTime).toBe(152);
    monotonicNowMs = 51_950;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.paused).toBe(false); // the group arrived: it plays on from where it waited
    expect(media.currentTime).toBe(152);
  });

  it("catching up as the host, waits ahead as a viewer does, and its pause to wait is no command", () => {
    const { media, commands } = fallenBehindOnAHalfSpeedLink(true);
    expect(media.currentTime).toBe(152);
    media.fire("seeked");
    expect(media.paused).toBe(true);
    media.fire("pause");
    vi.advanceTimersByTime(scrubPauseWindowMs);
    expect(commands).toEqual([]); // the group plays on, not paused by the host's wait
    monotonicNowMs = 51_950;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.paused).toBe(false); // the group arrived: it plays on from where it waited
    expect(media.currentTime).toBe(152);
  });

  it("jumps no further ahead than its player loads, however slow its link", () => {
    const media = new FakeMedia();
    media.currentTime = 100;
    media.loaded = [[0, 105]];
    const { connection } = fakeConnection({ ...paused, state: "playing", positionMs: 100_000 });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    for (let nowMonoMs = 1000; nowMonoMs <= 4000; nowMonoMs += 1000) {
      monotonicNowMs = nowMonoMs;
      media.currentTime = 100 + nowMonoMs / 1000;
      media.loaded = [[0, 105 + (0.1 * nowMonoMs) / 1000]];
      media.fire("progress");
    }
    media.currentTime = 50;
    media.fire("waiting");
    expect(media.currentTime).toBe(104 + waitAheadAtMostMs / 1000);
  });

  it("back after a minute without its link, aims ahead of the group by its link's time to load, not a minute (the owner's Chrome, staging, 2026-10-29; VQ133)", () => {
    const media = new FakeMedia();
    media.currentTime = 100;
    media.loaded = [[0, 105]];
    const { connection, notes } = fakeConnection({
      ...paused,
      state: "playing",
      positionMs: 100_000,
    });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    // Its link carries the film 2.5 times as fast as it plays: 4 s of picture in 1.6 s.
    const chunk: ChunkLoaded = {
      track: "video",
      loadMs: 1600,
      loadedKbps: 5000,
      qualityKbps: 2000,
      filmMs: 4000,
    };
    for (let nowMonoMs = 1000; nowMonoMs <= 4000; nowMonoMs += 1000) {
      monotonicNowMs = nowMonoMs;
      media.currentTime = 100 + nowMonoMs / 1000;
      media.loaded = [[0, 105 + (2.5 * nowMonoMs) / 1000]];
      media.dispatchEvent(new CustomEvent(playerLoadedChunkEvent, { detail: chunk }));
      media.fire("progress");
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    // Wi-Fi off for a minute: every load fails, nothing more arrives, and it plays out what it
    // loaded, standing still the last 15 s while the group plays on.
    for (let nowMonoMs = 5000; nowMonoMs <= 64_000; nowMonoMs += 1000) {
      monotonicNowMs = nowMonoMs;
      media.currentTime = Math.min(104 + (nowMonoMs - 4000) / 1000, 149);
      media.loaded = [[0, 149]];
      if (media.currentTime === 149 && media.readyState === 4) {
        media.readyState = 2;
        media.fire("waiting");
      }
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    // Back: a chunk loads at its link's speed, and it can play, 15 s behind its group at 164 s.
    media.loaded = [[0, 153]];
    media.dispatchEvent(new CustomEvent(playerLoadedChunkEvent, { detail: chunk }));
    media.fire("progress");
    media.readyState = 4;
    media.fire("canplay");
    // 80% of the 30 s it loads ahead, at 2.5 s of film a second, is 9.6 s ahead (D250 §4); a
    // minute's samples of nothing arriving read as a link that loads nothing, and it jumped 60 s.
    expect(media.currentTime).toBe(173.6);
    expect(notes.findLast((note) => note.kind === "sought")).toEqual({
      kind: "sought",
      positionMs: 149_000,
      toMs: 173_600,
      why: "catchUp",
      groupPositionMs: 164_000,
      aheadForLoadMs: 9600,
      aimedBy: "fill",
      lastLoadMs: 0,
      loadsFaster: 2.5,
    });
  });

  it("waiting ahead, follows a group that pauses to where it paused, and plays on from there", () => {
    const { media, setGroup } = fallenBehindOnAHalfSpeedLink();
    media.fire("seeked");
    monotonicNowMs = 10_000;
    setGroup({ ...paused, positionMs: 110_000 }, 10_000);
    expect(media.currentTime).toBe(110);
    media.fire("seeked");
    monotonicNowMs = 12_000;
    setGroup({ ...paused, state: "playing", positionMs: 110_000 }, 12_000);
    expect(media.paused).toBe(false);
    expect(media.currentTime).toBe(110); // not back to where it had waited
  });

  it("aims a catch-up seek ahead by how long its last seek took to load, up to a limit", () => {
    const media = new FakeMedia();
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
    });
    expect(media.currentTime).toBe(60); // its first seek, with no load timed yet
    media.loaded = [[0, 1]]; // nothing loaded where the group is
    media.readyState = 2;
    media.fire("seeking");
    monotonicNowMs = 2000;
    media.currentTime = 0; // it fell behind while it loaded
    media.readyState = 4;
    media.fire("canplay");
    expect(media.currentTime).toBe(62 + 2);
    media.readyState = 2;
    media.fire("seeking");
    monotonicNowMs = 2000 + 3 * aimAheadAtMostMs;
    media.currentTime = 0;
    media.readyState = 4;
    media.fire("canplay");
    expect(media.currentTime).toBe((monotonicNowMs + 60_000 + aimAheadAtMostMs) / 1000);
  });

  it("aims a catch-up seek only a moment ahead where it holds the film there already", () => {
    const media = new FakeMedia();
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    media.readyState = 2;
    media.fire("seeking");
    monotonicNowMs = 9000; // its last seek took 9 s to load
    media.currentTime = 0; // a phone locked and back, its film loaded from before
    media.loaded = [[0, 100]];
    media.readyState = 4;
    media.fire("canplay");
    expect(media.currentTime).toBe(69 + loadedCatchUpLeadMs / 1000);
  });
});
