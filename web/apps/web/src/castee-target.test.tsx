// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { everyRight, startingTuning } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  casteePlaybackIn,
  casteeStandingIn,
  isCasteeWaitingForOKIn,
  useCasteeTarget,
  type CasteeOf,
  type CasteeTarget,
  type WorkedSession,
} from "./castee-target.ts";
import { unansweredChoiceMs } from "./receiver-film-sound.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** The castee's say of how it plays: its film's level, a sound track and a subtitle. */
const playback = {
  delivery: "converted",
  sound: {
    audioTracks: [],
    channels: [{ channel: "film", level: 0.5, isMuted: false }],
  },
  picture: { subtitles: [], canPlayOriginal: false },
} as const;

/** The cast's session, the castee leading it, its film paused at 1:01. */
const snapshot = {
  status: "connected",
  memberId: 1,
  deviceId: 7,
  isHost: true,
  rights: everyRight,
  group: {
    state: "paused",
    positionMs: 61_000,
    rate: 1,
    fileId: 4,
    event: undefined,
    seekedFromMs: 0,
  },
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  roster: [
    {
      id: 1,
      name: "owner",
      isHost: true,
      devices: [
        {
          id: 6,
          role: "video",
          isBuffering: false,
          cannotKeepUp: undefined,
          status: undefined,
          isLeader: true,
          isCastee: true,
          playback,
        },
      ],
    },
  ],
  endReason: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tuning: startingTuning,
} as unknown as TogetherSnapshot;

/** A connection whose commands and choices are heard. */
function heardConnection(): NonNullable<WorkedSession["connection"]> & {
  readonly command: ReturnType<typeof vi.fn>;
  readonly chooseSound: ReturnType<typeof vi.fn>;
} {
  return {
    command: vi.fn(),
    chooseSound: vi.fn(),
    choosePicture: vi.fn(),
  } as unknown as NonNullable<WorkedSession["connection"]> & {
    readonly command: ReturnType<typeof vi.fn>;
    readonly chooseSound: ReturnType<typeof vi.fn>;
  };
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The castee's target as made of castee, read after each render. */
async function targetOf(castee: CasteeOf): Promise<() => CasteeTarget> {
  let latest: CasteeTarget | undefined;
  function Probe(): JSX.Element {
    latest = useCasteeTarget(castee);
    return <span />;
  }
  mounted = await mount(withServices(<Probe />));
  return () => {
    if (latest === undefined) {
      throw new Error("the probe did not render");
    }
    return latest;
  };
}

describe("the castee as the playback target (D555 §8)", () => {
  it("plays and pauses through the session, stands where the session says, and is ready once the castee is heard", async () => {
    const connection = heardConnection();
    const session = { snapshot, connection };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    expect(target()).toMatchObject({
      kind: "castee",
      positionMs: 61_000,
      reportedPositionMs: 61_000,
      durationMs: 600_000,
      isPaused: true,
      isReady: true,
    });
    await act(async () => {
      target().playOrPause();
      await Promise.resolve();
    });
    expect(connection.command).toHaveBeenCalledWith({ command: "play" });
  });

  it("shows Pause through a seek of its playing film, and a pause pressed then lands paused where the seek went (the owner, 2026-11-29)", async () => {
    // The core holds a playing group's seek Waiting until its castee plays from the new place.
    const seeking = {
      ...snapshot,
      group: { ...snapshot.group, state: "waiting", event: "seeked", positionMs: 300_000 },
    } as unknown as TogetherSnapshot;
    const connection = heardConnection();
    const session = { snapshot: seeking, connection };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    expect(target().isPaused).toBe(false);
    await act(async () => {
      target().seekTo(420_000);
      target().playOrPause();
      await Promise.resolve();
    });
    expect(connection.command.mock.calls).toEqual([
      [{ command: "seek", positionMs: 420_000 }],
      [{ command: "pause" }],
    ]);
  });

  it("takes no playback from another device of the member that is not a castee (D867 §12)", () => {
    const [own] = snapshot.roster;
    if (own === undefined) {
      throw new Error("the snapshot has no member");
    }
    const phone = { id: 9, role: "video", isBuffering: false, isCastee: false, playback };
    const withPhone = {
      ...snapshot,
      roster: [{ ...own, devices: [phone] }],
    } as unknown as TogetherSnapshot;
    expect(casteePlaybackIn(withPhone)).toBeUndefined();
    expect(casteePlaybackIn(snapshot)).toEqual(playback);
  });

  it("takes no wait for a press from another device of the member that is not a castee (D867 §12)", () => {
    const [own] = snapshot.roster;
    if (own === undefined) {
      throw new Error("the snapshot has no member");
    }
    const waiting = (isCastee: boolean): TogetherSnapshot =>
      ({
        ...snapshot,
        roster: [
          { ...own, devices: [{ id: 9, role: "video", isCastee, castState: "waitingForOK" }] },
        ],
      }) as unknown as TogetherSnapshot;
    expect(isCasteeWaitingForOKIn(waiting(false))).toBe(false);
    expect(isCasteeWaitingForOKIn(waiting(true))).toBe(true);
  });

  it("shows a seek chosen at once, its reported place left where the castee said until the castee says another (the rework plan, phase 3)", async () => {
    const connection = heardConnection();
    const session = { snapshot, connection };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    await act(async () => {
      target().seekTo(300_000);
      await Promise.resolve();
    });
    expect(target().positionMs).toBe(300_000);
    expect(target().reportedPositionMs).toBe(61_000);
  });

  // A report is the castee's say, never a person's choice: its tracks moving, by another remote or
  // the castee itself, send nothing back and so keep nothing (D903 §3).
  it("sends no track or subtitle choice as the castee's reports move from one track to another (D903 §3)", async () => {
    const connection = heardConnection();
    const reporting = (
      audioStreamId: number,
      subtitleKey: string | undefined,
    ): TogetherSnapshot => {
      const said = {
        ...playback,
        sound: {
          ...playback.sound,
          audioStreamId,
          audioTracks: [
            { streamId: 80, language: "en", kind: "plain" },
            { streamId: 81, language: "fr", kind: "plain" },
          ],
        },
        picture: {
          ...playback.picture,
          subtitleKey,
          subtitles: [{ key: "s5", label: "English" }],
        },
      };
      const [owner] = snapshot.roster;
      return {
        ...snapshot,
        roster: [{ ...owner, devices: [{ ...owner?.devices[0], playback: said }] }],
      } as unknown as TogetherSnapshot;
    };
    let report: ((said: TogetherSnapshot) => void) | undefined;
    let latest: CasteeTarget | undefined;
    function Probe(): JSX.Element {
      const [said, setSaid] = useState(() => reporting(80, undefined));
      report = setSaid;
      const session = { snapshot: said, connection };
      latest = useCasteeTarget({
        worked: session,
        cast: session,
        sent: { fileId: 4, durationMs: 600_000 },
        isHeard: true,
      });
      return <span />;
    }
    mounted = await mount(withServices(<Probe />));
    expect(latest?.tracks.audio?.currentStreamId).toBe(80);
    for (const [audioStreamId, subtitleKey] of [
      [81, "s5"],
      [80, undefined],
    ] as const) {
      await act(async () => {
        report?.(reporting(audioStreamId, subtitleKey));
        await Promise.resolve();
      });
    }
    expect(latest?.tracks.audio?.currentStreamId).toBe(80);
    expect(connection.chooseSound).not.toHaveBeenCalled();
    expect(connection.choosePicture).not.toHaveBeenCalled();
  });

  it("takes its film's sound and its choices from the cast's session, the castee's say, and sends a choice there", async () => {
    const worked = { snapshot, connection: heardConnection() };
    const castConnection = heardConnection();
    const target = await targetOf({
      worked,
      cast: { snapshot, connection: castConnection },
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    expect(target().sound).toMatchObject({ volume: 0.5, isMuted: false, canSetVolume: true });
    expect(target().choices).toMatchObject({
      kind: "castee",
      playback,
      report: { fileId: 4, snapshot },
    });
    await act(async () => {
      target().sound?.setMuted(true);
      await Promise.resolve();
    });
    expect(castConnection.chooseSound).toHaveBeenCalledWith({
      kind: "channel",
      channel: "film",
      level: 0.5,
      isMuted: true,
    });
  });

  // The remote's menus went while a guest's device led (the owner's cast, staging, 2026-12-31).
  it("takes its castee's say while another member's device leads the Watch Together session", async () => {
    const [own] = snapshot.roster;
    if (own === undefined) {
      throw new Error("the snapshot has no member");
    }
    const castee = own.devices.map((device) => ({ ...device, isLeader: false }));
    const guestLeads = {
      ...snapshot,
      roster: [
        { ...own, devices: castee },
        {
          ...own,
          id: 3,
          name: "guest",
          isHost: false,
          devices: [
            { id: 9, role: "video", isBuffering: false, isLeader: true, status: "loading" },
          ],
        },
      ],
    } as unknown as TogetherSnapshot;
    const session = { snapshot: guestLeads, connection: heardConnection() };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    expect(target().choices).toMatchObject({ kind: "castee", playback });
    expect(target().sound).toMatchObject({ volume: 0.5 });
    expect(casteeStandingIn(guestLeads)).toBe("present");
  });

  it("shows a sound choice the castee never answers until unansweredChoiceMs, then the castee's own say again, stepped from (D819)", async () => {
    const session = { snapshot, connection: heardConnection() };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: true,
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await act(async () => {
        target().sound?.setMuted(true);
        await Promise.resolve();
      });
      act(() => {
        vi.advanceTimersByTime(unansweredChoiceMs - 1);
      });
      expect(target().sound?.isMuted).toBe(true);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(target().sound?.isMuted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    await act(async () => {
      target().sound?.setVolume(0.55);
      await Promise.resolve();
    });
    expect(session.connection.chooseSound).toHaveBeenLastCalledWith({
      kind: "channel",
      channel: "film",
      level: 0.55,
      isMuted: false,
    });
  });

  it("takes no press while the castee is unheard, and says no sound where the castee says none (a Google Cast device's today)", async () => {
    const silent: TogetherSnapshot = {
      ...snapshot,
      roster: snapshot.roster.map((member) => ({
        ...member,
        devices: member.devices.map((device) => ({ ...device, playback: undefined })),
      })),
    };
    const session = { snapshot: silent, connection: heardConnection() };
    const target = await targetOf({
      worked: session,
      cast: session,
      sent: { fileId: 4, durationMs: 600_000 },
      isHeard: false,
    });
    expect(target().isReady).toBe(false);
    expect(target().sound).toBeUndefined();
    expect(target().choices.playback).toBeUndefined();
  });
});
