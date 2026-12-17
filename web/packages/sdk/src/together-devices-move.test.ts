// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { everyRight, type GroupView, type RosterDevice } from "./together.ts";
import type { TogetherConnection } from "./together-connection.ts";
import { browserPauseWindowMs, checkDriftEveryMs, scrubPauseWindowMs } from "./together-follow.ts";
import { ownMarkLastsMs, personsMovesOf } from "./together-own-moves.ts";
import {
  FakeMedia,
  FakePage,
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

const playing: GroupView = { ...paused, state: "playing" };

/** connection as device 8 of a session it leads, its member the host. */
function asLeader(connection: TogetherConnection): TogetherConnection {
  const leader: RosterDevice = {
    id: 8,
    role: "video",
    isBuffering: false,
    cannotKeepUp: undefined,
    status: "watching",
    isLeader: true,
  };
  return {
    ...connection,
    snapshot: () => ({
      ...connection.snapshot(),
      deviceId: 8,
      roster: [{ id: 1, name: "owner", joinOrder: 0, isHost: true, devices: [leader] }],
    }),
  };
}

/**
 * A player following group, every right its own, once in step with it: a follower, or its session's
 * leader where isLeading, its film shown where the page's controls are not where isBeyond says.
 */
function inStep(
  group: GroupView,
  options: { readonly isLeading?: boolean; readonly isBeyond?: () => boolean } = {},
): { media: FakeMedia } & ReturnType<typeof fakeConnection> {
  const media = new FakeMedia();
  const fake = fakeConnection(group);
  const connection = options.isLeading === true ? asLeader(fake.connection) : fake.connection;
  followGroup(media, connection, {
    fileId: 5,
    leads: everyRight,
    monotonicMs,
    ...(options.isBeyond === undefined ? {} : { hasControlsBeyondThePage: options.isBeyond }),
  });
  media.fire("seeked"); // the follower's own seek to the group's position
  vi.advanceTimersByTime(scrubPauseWindowMs);
  return { media, ...fake };
}

describe("a pause or a play nothing said its person made (D630)", () => {
  it("is its device's on a follower: sent to nobody, the player plays on with its group, and noted", () => {
    const { media, commands, notes } = inStep(playing);
    expect(media.paused).toBe(false);
    monotonicNowMs = 1000;
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([]);
    expect(media.paused).toBe(false);
    expect(notes).toContainEqual(
      expect.objectContaining({ kind: "devicesMove", why: "pause", positionMs: 60_000 }),
    );
    const noted = notes.find((note) => note.kind === "devicesMove");
    expect(noted !== undefined && "recentEvents" in noted ? noted.recentEvents : "").toContain(
      "pause@1000",
    );
  });

  it("is its device's on the leader too: no pause of the group's, and it plays on", () => {
    const { media, commands, notes } = inStep(playing, { isLeading: true });
    expect(media.paused).toBe(false);
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([]);
    expect(media.paused).toBe(false);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "pause" }));
  });

  it("puts a play its device made while the group is paused back to paused, sending nothing", () => {
    const { media, commands, notes } = inStep(paused);
    expect(media.paused).toBe(true);
    media.paused = false;
    media.fire("play");
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(commands).toEqual([]);
    expect(media.paused).toBe(true);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "play" }));
    expect(notes.some((note) => note.kind === "playedWhileHeld")).toBe(false);
  });

  it("is noted with the page's hidden on a follower whose hidden page paused it, which it holds", () => {
    const media = new FakeMedia();
    const page = new FakePage();
    const { connection, commands, notes } = fakeConnection(playing);
    followGroup(media, connection, { fileId: 5, leads: everyRight, monotonicMs, page });
    media.fire("seeked");
    vi.advanceTimersByTime(scrubPauseWindowMs);
    page.hide();
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(commands).toEqual([]);
    expect(media.paused).toBe(true);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "pause" }));
  });
});

describe("a pause or a play its person made (D630 §1)", () => {
  it("is the group's when a command of the page's marked it", () => {
    const { media, commands } = inStep(playing);
    personsMovesOf(media).mark("pause", monotonicNowMs);
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(commands).toEqual([{ command: "pause" }]);
  });

  it("is the group's on the leader when marked, and a marked play while paused is sent", () => {
    const leading = inStep(playing, { isLeading: true });
    personsMovesOf(leading.media).mark("pause", monotonicNowMs);
    leading.media.paused = true;
    leading.media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(leading.commands).toEqual([{ command: "pause" }]);

    const following = inStep(paused);
    personsMovesOf(following.media).mark("play", monotonicNowMs);
    following.media.paused = false;
    following.media.fire("play");
    expect(following.commands).toEqual([{ command: "play" }]);
  });

  it("is a media-session action's when it marked it as the page's commands do", () => {
    // The page's media-session play and pause pass through its play/pause command, which marks.
    const { media, commands } = inStep(playing);
    monotonicNowMs = 500;
    personsMovesOf(media).mark("pause", monotonicNowMs);
    monotonicNowMs = 520;
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(commands).toEqual([{ command: "pause" }]);
  });

  it("stays its person's unmarked where the film is shown beyond the page: receiver, full screen, picture in picture", () => {
    const { media, commands, notes } = inStep(playing, { isBeyond: () => true });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(commands).toEqual([{ command: "pause" }]);
    expect(notes.some((note) => note.kind === "devicesMove")).toBe(false);
  });

  it("is used up by its event, so the device's next pause is not taken for it", () => {
    const { media, commands } = inStep(playing);
    personsMovesOf(media).mark("pause", monotonicNowMs);
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(commands).toEqual([{ command: "pause" }]);
    commands.length = 0;
    media.paused = false; // the group still plays, as far as this player has heard
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs);
    expect(commands).toEqual([]);
  });

  it("is given up and noted when its event never comes", () => {
    const { media, notes } = inStep(playing);
    personsMovesOf(media).mark("play", monotonicNowMs);
    monotonicNowMs += ownMarkLastsMs + 1;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(notes).toContainEqual({ kind: "personsMarkExpired", why: "play" });
  });
});
