// SPDX-License-Identifier: MPL-2.0

// The session store's output and company, transition by transition (the state model, D752).
// Transition 12, a device list open as devices come and go, is cast-devices-open.test.tsx's.

import type { LiveSnapshot } from "@orpheum/sdk/live-connection";
import type { CastSending } from "@orpheum/sdk/live-messages";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetLazyScreensOnMount } from "./screen-code-load.ts";
import { castTakenWithinMs, outputAfter, outputHere } from "./session-output.ts";
import { companyOf, noteLinkMade, noteLinks, readLinks, type LinkWord } from "./session-company.ts";
import {
  attachLive,
  cancelHandOver,
  endHandOver,
  holdRemote,
  playHereFrom,
  readSessionOutput,
  startHandOver,
  type SessionPerson,
  type SessionState,
} from "./session-store.ts";

type Word = Pick<LiveSnapshot, "sending" | "isSendingKnown" | "deviceIds">;

/** A live connection whose word the test sets, telling its listeners. */
function fakeLive(): { say(sending: CastSending | undefined): void } {
  let now: Word = { sending: undefined, isSendingKnown: true, deviceIds: [] };
  const listeners = new Set<() => void>();
  attachLive(
    {
      snapshot: () => now,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    false,
  );
  return {
    say: (sending) => {
      now = { ...now, sending };
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

function cast(castId: number, more: Partial<CastSending> = {}): CastSending {
  return {
    castId,
    receiverDeviceId: 5,
    receiverName: "Living room",
    fileId: 9,
    itemName: "Movie Name",
    durationMs: 600_000,
    isAccepted: false,
    isGuestReceiver: false,
    ...more,
  };
}

function person(memberId: number, more: Partial<SessionPerson> = {}): SessionPerson {
  return {
    memberId,
    name: `Person ${String(memberId)}`,
    isHost: false,
    isYou: false,
    joinOrder: memberId - 1,
    device: undefined,
    isTalking: undefined,
    isLinkPoor: false,
    rights: undefined,
    ...more,
  };
}

function stateWith(people: readonly SessionPerson[]): SessionState {
  return {
    status: "connected",
    isHost: true,
    people,
    you: people.find((each) => each.isYou),
    host: people.find((each) => each.isHost),
    lastAction: undefined,
    position: undefined,
  };
}

const host = person(1, { isHost: true, isYou: true });
const membership = { credential: "host-credential" };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  resetLazyScreensOnMount();
  vi.useRealTimers();
});

describe("the output (D752)", () => {
  it("1: goes to the screen once it accepts the cast, the film playing here until then", () => {
    const live = fakeLive();
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, () => undefined);
    live.say(cast(7));
    vi.advanceTimersByTime(castTakenWithinMs - 1);
    const waiting = readSessionOutput();
    expect(waiting.where).toMatchObject({ kind: "handingOver", castId: 7, isSeen: true });
    expect([waiting.round, waiting.back]).toEqual([before.round, before.back]);
    live.say(cast(7, { isAccepted: true }));
    expect(readSessionOutput().where).toMatchObject({ kind: "another", isOver: false });
  });

  it("2: gives up at 30 s with no answer, the film still here as it played, and ends the cast", () => {
    const live = fakeLive();
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    const giveUp = vi.fn();
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, giveUp);
    live.say(cast(7));
    vi.advanceTimersByTime(castTakenWithinMs - 1);
    expect(readSessionOutput().where.kind).toBe("handingOver");
    expect(giveUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    const after = readSessionOutput();
    expect(after.where.kind).toBe("here");
    expect(after.ended).toEqual({ castId: 7, name: "Living room", reason: "unanswered" });
    expect([after.round, after.back]).toEqual([before.round, before.back]);
    expect(giveUp).toHaveBeenCalledOnce();
  });

  it("keeps when the hand-over was asked, on the monotonic clock, and where the film was sent from", () => {
    fakeLive();
    vi.spyOn(performance, "now").mockReturnValue(52_000);
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, () => undefined);
    expect(readSessionOutput().where).toMatchObject({
      kind: "handingOver",
      startedMonoMs: 52_000,
      sentFromPositionMs: 4_000,
    });
  });

  it("3: stays here as the screen says no, saying so", () => {
    fakeLive();
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, () => undefined);
    endHandOver(7, "declined");
    expect(readSessionOutput()).toMatchObject({
      where: { kind: "here" },
      ended: { castId: 7, reason: "declined" },
      round: 0,
    });
  });

  it("4: stays here with nothing said as the person cancels, a late taking not taking the film away", () => {
    const live = fakeLive();
    const giveUp = vi.fn();
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, giveUp);
    cancelHandOver(7);
    live.say(cast(7, { isAccepted: true }));
    expect(readSessionOutput()).toMatchObject({ where: { kind: "here" }, ended: undefined });
    vi.advanceTimersByTime(castTakenWithinMs);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it("5: comes back here from where the screen stood as the person plays it here, the cast said again ignored", () => {
    const live = fakeLive();
    live.say(cast(7, { isAccepted: true }));
    expect(readSessionOutput().where.kind).toBe("another");
    playHereFrom(7, { positionMs: 61_000, isPaused: true, isTakenBack: true });
    live.say(cast(7, { isAccepted: true, fileId: 10 }));
    expect(readSessionOutput()).toMatchObject({
      where: { kind: "here" },
      round: 1,
      back: { positionMs: 61_000, isPaused: true, isTakenBack: true },
    });
  });

  it("waits on another screen for the page showing it as the cast ends, and comes here as it lets go", () => {
    const live = fakeLive();
    live.say(cast(7, { isAccepted: true }));
    const release = holdRemote(7);
    live.say(undefined);
    expect(readSessionOutput().where).toMatchObject({ kind: "another", isOver: true });
    release();
    expect(readSessionOutput()).toMatchObject({ where: { kind: "here" }, leftCastId: 7 });
  });

  it("is lost, said so, as the server stops saying a cast it said this device hands over", () => {
    const live = fakeLive();
    startHandOver(7, { name: "Living room", sentFromPositionMs: 4_000 }, () => undefined);
    live.say(cast(7));
    live.say(undefined);
    expect(readSessionOutput()).toMatchObject({
      where: { kind: "here" },
      ended: { reason: "lost" },
    });
  });

  it("8: is the output's alone: a session's end moves nothing", () => {
    const playing = outputAfter(outputHere, {
      kind: "sent",
      sent: cast(7, { isAccepted: true }),
      isHeld: false,
    });
    const company = companyOf({
      hosting: undefined,
      viewing: undefined,
      state: undefined,
      links: undefined,
    });
    expect(company.kind).toBe("alone");
    expect(playing.where.kind).toBe("another"); // nothing in the output reads the company
  });
});

describe("the company (D752)", () => {
  const link: LinkWord = { id: 4, hostNote: "Mum", joinOrder: 1 };

  it("6: shows the person invited at once as the host makes their link", () => {
    noteLinkMade(12, link);
    const company = companyOf({
      hosting: membership,
      viewing: undefined,
      state: stateWith([host]),
      links: readLinks(12),
    });
    expect(company).toEqual({
      kind: "hosting",
      people: [host],
      invited: [{ linkId: 4, note: "Mum", joinOrder: 1 }],
    });
  });

  it("6: moves the person from invited to joined as their link is used, before the details say so", () => {
    noteLinkMade(12, link);
    const joined = person(2, { joinOrder: 1 });
    const company = companyOf({
      hosting: membership,
      viewing: undefined,
      state: stateWith([host, joined]),
      links: readLinks(12),
    });
    expect(company).toMatchObject({ kind: "hosting", people: [host, joined], invited: [] });
  });

  it("6: counts a link the details say was used as joined", () => {
    noteLinks(12, [{ ...link, usedByMemberId: 2 }]);
    const company = companyOf({
      hosting: membership,
      viewing: undefined,
      state: stateWith([host]),
      links: readLinks(12),
    });
    expect(company).toMatchObject({ invited: [] });
  });

  it("7: is alone again as the host ends the session before anyone joins", () => {
    noteLinkMade(12, link);
    const company = companyOf({
      hosting: undefined,
      viewing: undefined,
      state: undefined,
      links: readLinks(12),
    });
    expect(company).toEqual({ kind: "alone" });
  });

  it("9: is a guest's with the host while they are in it, and alone once they leave", () => {
    const state = stateWith([host, person(2, { isYou: true })]);
    expect(companyOf({ hosting: undefined, viewing: membership, state, links: undefined })).toEqual(
      { kind: "guest", host },
    );
    expect(
      companyOf({ hosting: undefined, viewing: undefined, state: undefined, links: undefined }),
    ).toEqual({ kind: "alone" });
  });
});
