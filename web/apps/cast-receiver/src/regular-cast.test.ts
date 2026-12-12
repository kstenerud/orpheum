// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import type { GuestSteps } from "./guest.ts";
import { ReceiverLog } from "./log.ts";
import { RegularCasts, stopsItselfAfterMs, type ReceiverAnswer } from "./regular-cast.ts";

/** A sender's launch under a grant, as the page sends it. */
const launch = {
  type: "guest",
  grant: "a grant",
  reach: {
    clientApi: "https://discovery.example/client/v1",
    coreId: "k7xq2",
    fingerprint: "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw",
    clientOrigin: "https://client.example",
    locator: "the-senders-locator",
  },
};

/** A receiver's regular casts and what they did. */
interface Receiver {
  readonly casts: RegularCasts;
  /** The steps of each cast it took, handed to the test by the fake taking. */
  readonly taken: GuestSteps[];
  readonly notes: string[];
  /** How many casts it stopped. */
  readonly stops: () => number;
}

/** The receiver's regular casts, each taken by a fake that hands its steps out to the test. */
function receiverOf(): Receiver {
  const video = document.createElement("video");
  const log = new ReceiverLog(document.createElement("div"), video);
  const notes: string[] = [];
  vi.spyOn(log, "note").mockImplementation((line) => {
    notes.push(line);
  });
  const taken: GuestSteps[] = [];
  let stops = 0;
  const casts = new RegularCasts(video, log, async (_request, steps) => {
    taken.push(steps);
    await Promise.resolve();
    return () => {
      stops += 1;
    };
  });
  return { casts, taken, notes, stops: () => stops };
}

/** Takes the launch, answered ready as device deviceId. */
async function takenAs(receiver: Receiver, deviceId: number): Promise<ReceiverAnswer[]> {
  const answers: ReceiverAnswer[] = [];
  receiver.casts.heard(
    launch,
    (said) => answers.push(said),
    () => undefined,
  );
  await vi.waitFor(() => {
    expect(receiver.taken.length).toBeGreaterThan(0);
  });
  receiver.taken.at(-1)?.answer({ type: "ready", deviceId });
  // Its stopping handed back, as a cast taken has.
  await new Promise((settled) => setTimeout(settled, 0));
  return answers;
}

/** What the receiver did at a message: what it answered, and how many homes it went so far. */
interface Heard {
  readonly answers: ReceiverAnswer[];
  readonly homes: () => number;
}

/** Hears message, keeping its answers and counting the homes it goes. */
function heardAt(receiver: Receiver, message: unknown): Heard {
  const answers: ReceiverAnswer[] = [];
  let homes = 0;
  receiver.casts.heard(
    message,
    (said) => answers.push(said),
    () => {
      homes += 1;
    },
  );
  return { answers, homes: () => homes };
}

/**
 * Hears message on the fake clock, counting the homes it goes by the time the receiver's own stop
 * would be due (D685 §1).
 */
function homesAt(receiver: Receiver, message: unknown): number {
  const heard = heardAt(receiver, message);
  vi.advanceTimersByTime(stopsItselfAfterMs);
  return heard.homes();
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a sender done with its device (D661)", () => {
  it("stays where it serves another device: a second person's cast taken, the first person's page done", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    await takenAs(receiver, 14);
    vi.useFakeTimers();
    const heard = heardAt(receiver, { type: "done", deviceId: 12 });
    vi.advanceTimersByTime(stopsItselfAfterMs);
    expect(heard.homes()).toBe(0);
    // Asking no sender to stop it (D685 §1).
    expect(heard.answers).toStrictEqual([]);
    // The first cast was stopped as the second came, the second's never.
    expect(receiver.stops()).toBe(1);
    expect(receiver.notes).toContain(
      "a sender is done with device 12: it serves device 14, staying",
    );
  });

  it("stops its cast and goes home where it serves the device named", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    vi.useFakeTimers();
    expect(homesAt(receiver, { type: "done", deviceId: 12 })).toBe(1);
    expect(receiver.stops()).toBe(1);
    expect(receiver.notes).toContain(
      "a sender is done with device 12: the device it serves, asking it to stop the receiver",
    );
  });

  it("goes home where it takes no cast, a device named or not", () => {
    vi.useFakeTimers();
    expect(homesAt(receiverOf(), { type: "done", deviceId: 12 })).toBe(1);
    const unnamed = receiverOf();
    expect(homesAt(unnamed, { type: "done" })).toBe(1);
    expect(unnamed.notes).toContain(
      "a sender is done: it takes no cast, asking it to stop the receiver",
    );
  });

  it("stays where a sender names no device while it takes a cast", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 14);
    vi.useFakeTimers();
    const heard = heardAt(receiver, { type: "done" });
    vi.advanceTimersByTime(stopsItselfAfterMs);
    expect(heard.homes()).toBe(0);
    expect(heard.answers).toStrictEqual([]);
    expect(receiver.stops()).toBe(0);
  });

  it("goes home at a done naming no device once the core ended the cast it took, or it failed", async () => {
    const ended = receiverOf();
    await takenAs(ended, 14);
    vi.useFakeTimers();
    ended.taken[0]?.onOver?.();
    expect(homesAt(ended, { type: "done" })).toBe(1);
    const failed = receiverOf();
    failed.casts.heard(
      launch,
      () => undefined,
      () => undefined,
    );
    failed.taken[0]?.answer({ type: "failed", reason: "refused" });
    expect(homesAt(failed, { type: "done" })).toBe(1);
  });
});

describe("a receiver that would stop asks its sender to stop it (D685)", () => {
  it("answers stopMe for the device it serves, its cast stopped at once, and stops itself only 2 s later", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    vi.useFakeTimers();
    const heard = heardAt(receiver, { type: "done", deviceId: 12 });
    expect(heard.answers).toStrictEqual([{ type: "stopMe", deviceId: 12 }]);
    expect(receiver.stops()).toBe(1);
    vi.advanceTimersByTime(stopsItselfAfterMs - 1);
    expect(heard.homes()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(heard.homes()).toBe(1);
    expect(receiver.notes).toContain("no sender stopped the receiver: going home");
  });

  it("answers stopMe naming no device at a done naming none while it takes no cast", () => {
    vi.useFakeTimers();
    const heard = heardAt(receiverOf(), { type: "done" });
    expect(heard.answers).toStrictEqual([{ type: "stopMe" }]);
    expect(heard.answers[0]).not.toHaveProperty("deviceId");
    expect(heard.homes()).toBe(0);
    vi.advanceTimersByTime(stopsItselfAfterMs);
    expect(heard.homes()).toBe(1);
  });

  it("asks each sender done in the 2 s but stops itself once", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    vi.useFakeTimers();
    let homes = 0;
    const answers: ReceiverAnswer[] = [];
    for (const done of [{ type: "done", deviceId: 12 }, { type: "done" }]) {
      receiver.casts.heard(
        done,
        (said) => answers.push(said),
        () => {
          homes += 1;
        },
      );
      vi.advanceTimersByTime(stopsItselfAfterMs / 2);
    }
    expect(answers).toStrictEqual([{ type: "stopMe", deviceId: 12 }, { type: "stopMe" }]);
    vi.advanceTimersByTime(stopsItselfAfterMs * 2);
    expect(homes).toBe(1);
  });

  it("asks the sender of a cast whose guest's part ended to stop it, and stops itself only 2 s later", async () => {
    const receiver = receiverOf();
    const answers: ReceiverAnswer[] = [];
    let homes = 0;
    receiver.casts.heard(
      launch,
      (said) => answers.push(said),
      () => {
        homes += 1;
      },
    );
    await vi.waitFor(() => {
      expect(receiver.taken.length).toBeGreaterThan(0);
    });
    receiver.taken.at(-1)?.answer({ type: "ready", deviceId: 12 });
    vi.useFakeTimers();
    receiver.taken.at(-1)?.goHome();
    expect(answers.at(-1)).toStrictEqual({ type: "stopMe", deviceId: 12 });
    expect(homes).toBe(0);
    vi.advanceTimersByTime(stopsItselfAfterMs);
    expect(homes).toBe(1);
  });

  it("stays where a cast came in the 2 s after it asked to be stopped", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    vi.useFakeTimers();
    let homes = 0;
    const goHome = (): void => {
      homes += 1;
    };
    receiver.casts.heard({ type: "done", deviceId: 12 }, () => undefined, goHome);
    vi.advanceTimersByTime(stopsItselfAfterMs / 2);
    receiver.casts.heard(launch, () => undefined, goHome);
    vi.advanceTimersByTime(stopsItselfAfterMs * 2);
    expect(homes).toBe(0);
    expect(receiver.notes.at(-1)).toContain("staying");
  });
});
