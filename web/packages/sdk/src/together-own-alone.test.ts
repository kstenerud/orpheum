// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { everyRight, type GroupView, type RosterDevice } from "./together.ts";
import { browserPauseWindowMs, checkDriftEveryMs, scrubPauseWindowMs } from "./together-follow.ts";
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

const playing: GroupView = { ...paused, state: "playing" };

/** A video device of the roster, id, leading where isLeader. */
function videoDevice(id: number, isLeader: boolean): RosterDevice {
  return {
    id,
    role: "video",
    isBuffering: false,
    cannotKeepUp: undefined,
    status: "watching",
    isLeader,
  };
}

/**
 * Device 8 leading its own session where isOwnSession, in step with group, every right its own: alone
 * in it, or with otherDevices beside it in its roster.
 */
function leadingOwn(
  group: GroupView,
  options: {
    readonly isOwnSession: boolean;
    readonly otherDevices?: readonly RosterDevice[];
    readonly isOpen?: boolean;
  },
): { media: FakeMedia } & ReturnType<typeof fakeConnection> {
  const media = new FakeMedia();
  const fake = fakeConnection(group);
  const devices = [videoDevice(8, true), ...(options.otherDevices ?? [])];
  const connection = {
    ...fake.connection,
    snapshot: () => ({
      ...fake.connection.snapshot(),
      deviceId: 8,
      isOpen: options.isOpen,
      roster: [{ id: 1, name: "owner", joinOrder: 0, isHost: true, devices }],
    }),
  };
  followGroup(media, connection, {
    fileId: 5,
    leads: everyRight,
    monotonicMs,
    ...(options.isOwnSession ? { isOwnSession: true } : {}),
  });
  media.fire("seeked"); // the follower's own seek to the group's position
  vi.advanceTimersByTime(scrubPauseWindowMs);
  return { media, ...fake };
}

describe("a device alone in its own session (D840)", () => {
  it("takes a pause nothing marked for its person's: the group is paused, and it stays paused", () => {
    const { media, commands, notes } = leadingOwn(playing, { isOwnSession: true });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([{ command: "pause" }]);
    expect(media.paused).toBe(true);
    expect(notes.some((note) => note.kind === "devicesMove")).toBe(false);
  });

  it("takes a play nothing marked for its person's while the group is paused", () => {
    const { media, commands } = leadingOwn(paused, { isOwnSession: true });
    media.paused = false;
    media.fire("play");
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(commands).toContainEqual(expect.objectContaining({ command: "play" }));
  });

  it("undoes it as its device's once another player is in its session (D840 §2)", () => {
    const { media, commands, notes } = leadingOwn(playing, {
      isOwnSession: true,
      otherDevices: [videoDevice(9, false)],
    });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([]);
    expect(media.paused).toBe(false);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "pause" }));
  });

  it("is a panel's company still alone: a remote is no other player", () => {
    const panel: RosterDevice = { ...videoDevice(9, false), role: "panel" };
    const { media, commands } = leadingOwn(playing, { isOwnSession: true, otherDevices: [panel] });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([{ command: "pause" }]);
  });

  it("is not so once Start opened it to others: a lone pause is its device's (D841 §3)", () => {
    const { media, commands, notes } = leadingOwn(playing, { isOwnSession: true, isOpen: true });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([]);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "pause" }));
  });

  it("is not so in Watch Together, where a lone device's pause is still its device's (D840 §3)", () => {
    const { media, commands, notes } = leadingOwn(playing, { isOwnSession: false });
    media.paused = true;
    media.fire("pause");
    vi.advanceTimersByTime(browserPauseWindowMs * 2);
    expect(commands).toEqual([]);
    expect(notes).toContainEqual(expect.objectContaining({ kind: "devicesMove", why: "pause" }));
  });
});
