// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  heavyChunkLoadKbps,
  readyAheadOfNextChunkPercent,
  setReadyAheadPercent,
  tellNextChunkLoadMs,
} from "./ready-ahead.ts";
import {
  isAskedToPlay,
  isWaitingToPlay,
  startCheckEveryMs,
  startGateOf,
  startGateWaitChangedEvent,
} from "./start-gate.ts";
import { everyRight, type RosterDevice, type RosterMember } from "./together.ts";
import type { TogetherConnection } from "./together-connection.ts";
import { refillAheadMs } from "./together-media.ts";
import { playerLoadedChunkEvent, playerMovedItselfEvent } from "./together-player-events.ts";
import {
  FakeMedia,
  fakeConnection,
  paused,
  followGroup,
  stopEveryFollower,
} from "./test-follow.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  stopEveryFollower();
  vi.useRealTimers();
  setReadyAheadPercent(readyAheadOfNextChunkPercent);
});

/**
 * The owner's film on a Fire TV (staging, 2026-10-28): resumed at 1798.9 s, its first
 * chunk loaded from 1794.96 s to 1800.47 s, canplay said; its next chunk, 10.4 s of film, about
 * 10 MB at some 9 Mb/s, expected to take 2.3 s.
 */
function resumedMedia(): FakeMedia {
  const media = new FakeMedia();
  media.currentTime = 1798.9;
  media.loaded = [[1794.96, 1800.47]];
  media.readyState = 4;
  tellNextChunkLoadMs(media, () => ({ loadMs: 2300, from: "confident" }));
  return media;
}

/** A play the gate makes, counted. */
function countedPlay(media: FakeMedia): { readonly how: () => void; readonly plays: () => number } {
  let plays = 0;
  return {
    how: () => {
      plays += 1;
      void media.play();
    },
    plays: () => plays,
  };
}

describe("a player alone starts only once what it loaded outlasts its next chunk's load (start-gate.ts)", () => {
  it("does not play the Addams shape, 1.6 s loaded with its next chunk 2.3 s away, until more arrives", () => {
    const media = resumedMedia();
    const gate = startGateOf(media);
    const play = countedPlay(media);
    gate.play(play.how);
    media.fire("canplay");
    vi.advanceTimersByTime(2000);
    expect(play.plays()).toBe(0);
    expect(media.paused).toBe(true);
    expect(gate.isWaiting()).toBe(true);
    // The next chunk arrives: 12 s ahead.
    media.loaded = [[1794.96, 1810.87]];
    media.fire(playerLoadedChunkEvent);
    expect(play.plays()).toBe(1);
    expect(media.paused).toBe(false);
    expect(gate.lastWait()).toEqual({
      waitedForAheadMs: (2300 * readyAheadOfNextChunkPercent) / 100,
      nextChunkLoadMs: 2300,
      nextChunkLoadFrom: "confident",
    });
    vi.advanceTimersByTime(2000);
    expect(play.plays()).toBe(1);
  });

  it("starts at once on a fast link with small chunks: 1 s loaded, its next 2 s chunk loading at 10 times", () => {
    const media = new FakeMedia();
    media.currentTime = 30;
    media.loaded = [[28, 31]];
    tellNextChunkLoadMs(media, () => ({ loadMs: 200, from: "confident" }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    expect(play.plays()).toBe(1);
    expect(gate.lastWait()).toBeUndefined();
  });

  it("does not play a video that stands before where its playback starts it, though its chunk's start is loaded, until its playback has put it there", () => {
    // A cast taken back 4.4 s in (CI, 2026-12-14): the chunk the place lies in loaded from its
    // start, the video at 0 until hls.js seeks it; played then, it played the film's start.
    const media = new FakeMedia();
    media.currentTime = 0;
    media.loaded = [[0.08, 12.08]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadMs: 500, from: "confident" }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.startsAt(4.4);
    gate.play(play.how);
    vi.advanceTimersByTime(startCheckEveryMs * 3);
    expect(play.plays()).toBe(0);
    expect(gate.isWaiting()).toBe(true);
    media.currentTime = 4.42;
    media.dispatchEvent(new Event("seeking"));
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(1);
  });

  it("plays a video sought by its person before its playback put it where it starts, and one whose playback is over", () => {
    const media = new FakeMedia();
    media.currentTime = 0;
    media.loaded = [[0.08, 12.08]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadMs: 500, from: "confident" }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.startsAt(4.4);
    media.currentTime = 1;
    media.dispatchEvent(new Event("seeking"));
    gate.play(play.how);
    expect(play.plays()).toBe(1);
    media.pause();
    const stop = gate.startsAt(8);
    stop();
    gate.play(play.how);
    expect(play.plays()).toBe(2);
  });

  it("starts a film from its beginning, its first picture loaded from 0.08 s, not from 0", () => {
    // Season 2's first episode on the Mac and a film on the Fire TV never started by themselves
    // (staging, 2026-10-28: buffered 0.08–12.08 s, the position 0): the start read nothing loaded
    // where it stood, and a paused player steps over no gap, so the wait never ended.
    const media = new FakeMedia();
    media.currentTime = 0;
    media.loaded = [[0.08, 12.08]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadMs: 500, from: "confident" }));
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(1);
  });

  it("plays on after a seek far ahead that stands a moment before what it loaded there", () => {
    // A television's cast sought from its film's first minute to 1347.054 s read nothing loaded
    // ahead, readyState 4, and never played (production, 2026-12-07): the gate looked for the gap
    // before the film's first stretch alone, and the seek's was its second.
    const media = new FakeMedia();
    media.currentTime = 1347.054;
    media.loaded = [
      [0.08, 60],
      [1347.1, 1367.1],
    ];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadMs: 500, from: "confident" }));
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(1);
  });

  it("starts a film of 10 s loaded whole, its last sample ending a hair before its duration", () => {
    // The browser tier's warm-up film never started (2026-10-28): 9.999999 s loaded ahead of its
    // first picture, short of the 10 s wait, and loaded to 10.083333 s of 10.083334.
    const media = new FakeMedia();
    media.currentTime = 0;
    media.duration = 10.083_334;
    media.loaded = [[0.083_334, 10.083_333]];
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(1);
  });

  it("waits longer on a slow link: its next 10 s chunk loading at 0.8 times", () => {
    const media = new FakeMedia();
    media.currentTime = 30;
    media.loaded = [[30, 40]];
    tellNextChunkLoadMs(media, () => ({ loadMs: 12_500, from: "confident" }));
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    const readyOnMs = (12_500 * readyAheadOfNextChunkPercent) / 100;
    media.loaded = [[30, 30 + (readyOnMs - 100) / 1000]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(0);
    media.loaded = [[30, 30 + (readyOnMs + 1) / 1000]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(1);
  });

  it("waits for a heavy first chunk by its size, past what its reckoned load asks (the 11-25 batch's item 5)", () => {
    // Staging, 2026-11-12, the testing Fire TV: play began with 3.2 s loaded, its next chunk 24.4 MB
    // reckoned at about 2 s, and it took 8.8 s: the film stood 1.3 s at 0:03.
    const media = new FakeMedia();
    media.currentTime = 0;
    media.loaded = [[0, 3.2]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadMs: 2055, from: "confident", bits: 195_200_000 }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    expect(play.plays()).toBe(0);
    media.loaded = [[0, 9.7]];
    media.fire(playerLoadedChunkEvent);
    expect(play.plays()).toBe(0);
    media.loaded = [[0, 13.6]];
    media.fire(playerLoadedChunkEvent);
    expect(play.plays()).toBe(1);
    expect(gate.lastWait()).toEqual({
      waitedForAheadMs: 195_200_000 / heavyChunkLoadKbps,
      nextChunkLoadMs: 2055,
      nextChunkLoadFrom: "confident",
    });
  });

  it("waits by the server's margin once the page sets it", () => {
    setReadyAheadPercent(300);
    const media = new FakeMedia();
    media.currentTime = 30;
    media.loaded = [[30, 30 + 4.5]]; // enough at 150%, of a 2 s load
    tellNextChunkLoadMs(media, () => ({ loadMs: 2000, from: "confident" }));
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(0);
    media.loaded = [[30, 36.001]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(1);
  });

  it("waits for refillAheadMs where its player cannot say how long its next chunk takes", () => {
    const media = new FakeMedia();
    media.currentTime = 30;
    media.loaded = [[30, 30 + (refillAheadMs - 100) / 1000]];
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    expect(play.plays()).toBe(0);
    media.loaded = [[30, 30 + refillAheadMs / 1000]];
    media.fire("progress");
    expect(play.plays()).toBe(1);
    expect(gate.lastWait()).toEqual({ waitedForAheadMs: refillAheadMs, nextChunkLoadFrom: "none" });
  });

  it("waits for no more than its player loads ahead where it cannot say its next chunk's load (the owner's skip forward, 2026-11-26)", () => {
    // Staging, 2026-11-26, a Chromecast that had measured no link sought 10 s on to 30.7 s of file
    // 1285: 4.2 s loaded ahead, its picture's room letting it load 1.9 s ahead, and it waited for 10 s.
    const media = new FakeMedia();
    media.currentTime = 30.726;
    media.loaded = [[0.04, 34.91]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({ loadsAheadAtMostMs: 1918 }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    expect(play.plays()).toBe(1);
    expect(gate.lastWait()).toBeUndefined();
  });

  it("plays at once where the browser loads no more while it is paused", () => {
    const media = resumedMedia();
    media.networkState = 1; // NETWORK_IDLE: preload stopped at the metadata
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(1);
  });

  it("waits for no more than its player loads ahead, which a paused player never passes (the owner's cast, 2026-11-26)", () => {
    // Staging, 2026-11-26, a Chromecast cast file 1284 at 8.0 s: chunks 1 and 2 held to 11.43 s, its
    // next chunk 10 s long, which its picture's room lets it load only 1.9 s ahead, and reckoned to
    // take 2.4 s: it waited for 3.6 s ahead with 3.4 s loaded and nothing more to come.
    const media = new FakeMedia();
    media.currentTime = 7.987;
    media.loaded = [[5.46, 11.43]];
    media.readyState = 4;
    tellNextChunkLoadMs(media, () => ({
      loadMs: 2400,
      from: "confident",
      bits: 46_000_000,
      loadsAheadAtMostMs: 1877,
    }));
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    expect(play.plays()).toBe(1);
    expect(gate.lastWait()).toBeUndefined();
  });

  it("gives its wait up when the person plays it themselves, playing nothing more", () => {
    const media = resumedMedia();
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    void media.play(); // the person's press
    media.fire("play");
    media.loaded = [[1794.96, 1810.87]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(0);
    expect(gate.isWaiting()).toBe(false);
  });

  it("keeps its wait through a play paused again before it is heard, and plays once enough is (2026-11-11)", () => {
    const media = resumedMedia();
    const play = countedPlay(media);
    const gate = startGateOf(media);
    gate.play(play.how);
    // The web app's press kept for the start: played and paused at once, its events heard after.
    void media.play();
    media.pause();
    media.fire("play");
    media.fire("pause");
    expect(gate.isWaiting()).toBe(true);
    media.loaded = [[1794.96, 1810.87]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(play.plays()).toBe(1);
  });

  it("plays a start asked once enough is loaded at once, in place of one waiting, and only that once", () => {
    const media = resumedMedia();
    const gate = startGateOf(media);
    let plays = 0;
    // A play the browser refuses for want of a press: the element stays paused, and no play is heard.
    const refused = (): void => {
      plays += 1;
    };
    gate.play(refused); // as the page opens, too little loaded: it waits
    expect(gate.isWaiting()).toBe(true);
    media.loaded = [[1794.96, 1810.87]];
    gate.play(refused); // at the load's start, enough loaded: at once
    expect(plays).toBe(1);
    expect(gate.isWaiting()).toBe(false);
    vi.advanceTimersByTime(startCheckEveryMs * 4);
    expect(plays).toBe(1);
  });
});

describe("a player alone plays on after a seek only once what it loaded outlasts its next chunk's load", () => {
  /** A playing film at 60 s, all of 0-120 s loaded, its next chunk 2 s away, which the gate started. */
  function playingStarted(): { media: FakeMedia; plays: () => number } {
    const media = new FakeMedia();
    media.currentTime = 60;
    media.loaded = [[0, 120]];
    tellNextChunkLoadMs(media, () => ({ loadMs: 2000, from: "confident" }));
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    media.fire("play");
    return { media, plays: play.plays };
  }

  it("is not paused as it seeks to the film's end, where a play would start the film over", () => {
    const { media, plays } = playingStarted();
    media.duration = 1500;
    media.currentTime = 1500 - 1e-11; // a Fire TV's, a hair short of the duration it says
    media.seeking = true;
    media.fire("seeking");
    expect(media.paused).toBe(false);
    expect(startGateOf(media).isOwnPause()).toBe(false);
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(plays()).toBe(1); // only the start's
  });

  it("gives its hold up when the element it holds has ended, and does not play it", () => {
    const { media, plays } = playingStarted();
    media.currentTime = 1000;
    media.seeking = true;
    media.fire("seeking");
    expect(media.paused).toBe(true);
    media.ended = true;
    media.loaded = [[0, 1010]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(plays()).toBe(1); // only the start's
    expect(startGateOf(media).isWaiting()).toBe(false);
  });

  it("is paused as it seeks where little is loaded, by its own pause, and played on once enough is", () => {
    const { media, plays } = playingStarted();
    const gate = startGateOf(media);
    media.currentTime = 1000;
    media.seeking = true;
    media.fire("seeking");
    expect(media.paused).toBe(true);
    expect(gate.isOwnPause()).toBe(true);
    media.fire("pause");
    media.seeking = false;
    media.loaded = [
      [0, 120],
      [998, 1001],
    ];
    media.fire("seeked");
    expect(plays()).toBe(1); // only the start's
    media.loaded = [
      [0, 120],
      [998, 1003.001],
    ];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(plays()).toBe(2);
    expect(media.paused).toBe(false);
    expect(gate.lastWait()).toEqual({
      waitedForAheadMs: 3000,
      nextChunkLoadMs: 2000,
      nextChunkLoadFrom: "confident",
    });
  });

  it("plays on through a seek into what it loaded, never paused", () => {
    const { media, plays } = playingStarted();
    media.currentTime = 90;
    media.seeking = true;
    media.fire("seeking");
    expect(media.paused).toBe(false);
    expect(plays()).toBe(1);
  });

  it("plays on through the player's own step over a gap", () => {
    const { media } = playingStarted();
    media.fire(playerMovedItselfEvent);
    media.currentTime = 120.05;
    media.seeking = true;
    media.fire("seeking");
    expect(media.paused).toBe(false);
  });
});

/** This device, 8, in the roster. */
const thisDevice = 8;

/** A device of the roster, leading its session or not. */
function device(id: number, role: string, isLeader = false): RosterDevice {
  return { id, role, isBuffering: false, cannotKeepUp: undefined, status: "watching", isLeader };
}

/** connection, its snapshot's roster the devices given, this device among them. */
function withRoster(
  connection: TogetherConnection,
  devices: readonly RosterDevice[],
): TogetherConnection {
  const member: RosterMember = { id: 1, name: "owner", joinOrder: 0, isHost: true, devices };
  return {
    ...connection,
    snapshot: () => ({ ...connection.snapshot(), deviceId: thisDevice, roster: [member] }),
  };
}

/** A cast's receiver at the resumed shape, following its session as led by isLeading. */
function resumedReceiver(
  isLeading: boolean,
): { media: FakeMedia } & ReturnType<typeof fakeConnection> {
  const media = resumedMedia();
  const fake = fakeConnection({ ...paused, state: "idle", fileId: 0 });
  const roster = [
    device(thisDevice, "video", isLeading),
    device(33, isLeading ? "panel" : "video", !isLeading),
  ];
  followGroup(media, withRoster(fake.connection, roster), {
    fileId: 5,
    leads: everyRight,
    monotonicMs: () => 0,
  });
  return { media, ...fake };
}

describe("a session's leader starts only with enough loaded ahead, and says so truthfully", () => {
  it("waits before its first play, saying it buffers and does not play until it plays", () => {
    const { media, setGroup, connection, reports, commands } = resumedReceiver(true);
    setGroup({ ...paused, positionMs: 1_798_900, state: "waiting", event: "changedItem" }, 0);
    expect(media.paused).toBe(true);
    connection.reportState();
    expect(reports.at(-1)).toMatchObject({ isPlaying: false, isBuffering: true });
    media.loaded = [[1794.96, 1810.87]];
    media.fire(playerLoadedChunkEvent);
    expect(media.paused).toBe(false);
    media.fire("play");
    media.fire("playing");
    expect(reports.at(-1)).toMatchObject({ isPlaying: true, isBuffering: false });
    expect(commands).toEqual([]);
  });

  it("never plays a start its group paused while it waited", () => {
    const { media, setGroup } = resumedReceiver(true);
    setGroup({ ...paused, positionMs: 1_798_900, state: "waiting", event: "changedItem" }, 0);
    setGroup({ ...paused, positionMs: 1_798_900, state: "paused", event: "paused" }, 500);
    media.loaded = [[1794.96, 1810.87]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(media.paused).toBe(true);
  });

  it("sends no pause for everyone as it holds its own seek until enough is loaded", () => {
    const { media, setGroup, commands } = resumedReceiver(true);
    media.loaded = [[0, 7200]];
    setGroup({ ...paused, positionMs: 1_798_900, state: "playing", event: "played" }, 0);
    media.fire("play");
    expect(media.paused).toBe(false);
    media.loaded = [[1790, 1800.47]];
    media.currentTime = 600;
    media.seeking = true;
    media.fire("seeking");
    media.fire("pause");
    expect(media.paused).toBe(true);
    expect(commands.filter((command) => command.command === "pause")).toEqual([]);
  });

  it("stands aside while it follows another device's lead: its follower plays it", () => {
    const { media } = resumedReceiver(false);
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(1);
  });
});

describe("a cast's receiver asked to play before its session's welcome says it leads", () => {
  /**
   * The owner's cast to a Fire TV (staging, 2026-10-28, fileId 5664): the receiver's player joined
   * its session as its page asked its start gate to play, its roster empty until the welcome; the
   * gate took it for a follower and played at once, and once it led it played with nothing loaded
   * ahead (loadedAheadMs=0), ran dry at once and played again 0.1 s later.
   */
  it("waits for enough loaded ahead, as a leader does, never playing at once as a follower would", () => {
    const media = new FakeMedia();
    media.currentTime = 2727.77;
    media.readyState = 0;
    const fake = fakeConnection({ ...paused, state: "idle", fileId: 0 });
    let isWelcomed = false;
    const member: RosterMember = {
      id: 1,
      name: "owner",
      joinOrder: 0,
      isHost: true,
      devices: [device(thisDevice, "video", true), device(33, "panel")],
    };
    followGroup(
      media,
      {
        ...fake.connection,
        snapshot: () => {
          const snapshot = fake.connection.snapshot();
          return isWelcomed
            ? { ...snapshot, deviceId: thisDevice, roster: [member] }
            : { ...snapshot, deviceId: undefined, group: undefined, roster: [] };
        },
      },
      { fileId: 5, leads: everyRight, monotonicMs: () => 0 },
    );
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(0);
    isWelcomed = true;
    fake.setGroup({ ...paused, positionMs: 2_727_770, state: "waiting", event: "changedItem" }, 0);
    media.readyState = 3;
    media.loaded = [[2725.92, 2728.5]]; // a moment loaded: canplay, where the TV played
    media.fire("canplay");
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(media.paused).toBe(true);
    media.loaded = [[2725.92, 2727.77 + refillAheadMs / 1000]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(media.paused).toBe(false);
  });
});

describe("a page whose one connection was welcomed as a panel, asked to play before its roster says it plays", () => {
  /**
   * The acceptance test's sync (2026-12-20): the host's page, one connection welcomed as a panel
   * (session-connection.ts), asked its gate to play the film put on; the gate took it for a follower
   * and played at once on 2 s loaded, where a leader waits for its runway, and the guest, still
   * loading, started a second behind and took 6 s to catch up.
   */
  it("waits for enough loaded ahead, as a leader does, never playing at once as a follower would", () => {
    const media = new FakeMedia();
    media.readyState = 0;
    const fake = fakeConnection({ ...paused, state: "idle", fileId: 0 });
    let isPlayer = false;
    const member = (): RosterMember => ({
      id: 1,
      name: "owner",
      joinOrder: 0,
      isHost: true,
      devices: [isPlayer ? device(thisDevice, "both", true) : device(thisDevice, "panel")],
    });
    followGroup(
      media,
      {
        ...fake.connection,
        snapshot: () => ({
          ...fake.connection.snapshot(),
          deviceId: thisDevice,
          roster: [member()],
        }),
      },
      { fileId: 5, leads: everyRight, monotonicMs: () => 0 },
    );
    const play = countedPlay(media);
    startGateOf(media).play(play.how);
    expect(play.plays()).toBe(0);
    isPlayer = true;
    fake.setGroup({ ...paused, positionMs: 0, state: "waiting", event: "changedItem" }, 0);
    media.readyState = 3;
    media.loaded = [[0.08, 2.08]];
    media.fire("canplay");
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(media.paused).toBe(true);
    media.loaded = [[0.08, 0.08 + refillAheadMs / 1000]];
    vi.advanceTimersByTime(startCheckEveryMs);
    expect(media.paused).toBe(false);
  });
});

describe("whether a paused element is asked to play, which makes its slow load a stall (starts-chunks-remote-2026-10-29.md §1.1)", () => {
  it("is while its start gate's play waits, and not before nor once given up", () => {
    const media = resumedMedia();
    expect(isAskedToPlay(media)).toBe(false); // a film page's hidden player, loading before Play
    const gate = startGateOf(media);
    expect(isAskedToPlay(media)).toBe(false);
    gate.play(countedPlay(media).how);
    expect(isAskedToPlay(media)).toBe(true);
    gate.cancel();
    expect(isAskedToPlay(media)).toBe(false);
  });

  it("is while it follows a group that plays or waits, not one paused, nor once it follows no more", () => {
    const media = new FakeMedia();
    const { connection, setGroup } = fakeConnection(paused);
    const unfollow = followGroup(media, connection, {
      fileId: 5,
      leads: everyRight,
      monotonicMs: () => 0,
    });
    expect(isAskedToPlay(media)).toBe(false);
    setGroup({ ...paused, state: "waiting" }, 0);
    expect(isAskedToPlay(media)).toBe(true);
    setGroup({ ...paused, state: "playing" }, 0);
    expect(isAskedToPlay(media)).toBe(true);
    setGroup(paused, 0);
    expect(isAskedToPlay(media)).toBe(false);
    setGroup({ ...paused, state: "waiting" }, 0);
    unfollow();
    expect(isAskedToPlay(media)).toBe(false);
  });
});

describe("the start gate tells its element as a play starts and stops waiting, for its page to show it (the owner, 2026-11-15)", () => {
  /** How many times the gate told media its wait changed, and whether it waited then. */
  function toldOf(media: FakeMedia): { readonly told: boolean[] } {
    const told: boolean[] = [];
    media.addEventListener(startGateWaitChangedEvent, () => {
      told.push(isWaitingToPlay(media));
    });
    return { told };
  }

  it("tells it at the start's wait and at its play, the element playing by then", () => {
    const media = resumedMedia();
    expect(isWaitingToPlay(media)).toBe(false); // no gate yet
    const { told } = toldOf(media);
    const gate = startGateOf(media);
    let wasPausedWhenTold: boolean | undefined;
    media.addEventListener(startGateWaitChangedEvent, () => {
      wasPausedWhenTold = media.paused;
    });
    gate.play(countedPlay(media).how);
    expect(told).toEqual([true]);
    gate.play(countedPlay(media).how); // another play in its place: still waiting, nothing told
    expect(told).toEqual([true]);
    media.loaded = [[1794.96, 1810.87]];
    media.fire(playerLoadedChunkEvent);
    expect(told).toEqual([true, false]);
    expect(wasPausedWhenTold).toBe(false);
  });

  it("tells it as a wait is given up, and at a seek's hold and its play on", () => {
    const media = resumedMedia();
    const { told } = toldOf(media);
    const gate = startGateOf(media);
    gate.play(countedPlay(media).how);
    gate.cancel();
    expect(told).toEqual([true, false]);
    expect(isWaitingToPlay(media)).toBe(false);
    // Playing, it seeks to where nothing is loaded: held, then played on once enough is.
    media.loaded = [[1794.96, 1810.87]];
    gate.play(countedPlay(media).how);
    expect(media.paused).toBe(false);
    media.currentTime = 3000;
    media.fire("seeking");
    expect(media.paused).toBe(true);
    expect(told).toEqual([true, false, true]);
    media.loaded = [[2999, 3012]];
    media.fire("progress");
    expect(media.paused).toBe(false);
    expect(told).toEqual([true, false, true, false]);
  });
});
