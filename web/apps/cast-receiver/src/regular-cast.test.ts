// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import type { GuestAnswer, GuestSteps } from "./guest.ts";
import { ReceiverLog } from "./log.ts";
import { RegularCasts } from "./regular-cast.ts";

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
async function takenAs(receiver: Receiver, deviceId: number): Promise<GuestAnswer[]> {
  const answers: GuestAnswer[] = [];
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

/** Hears message, counting the homes it goes. */
function homesAt(receiver: Receiver, message: unknown): number {
  let homes = 0;
  receiver.casts.heard(
    message,
    () => undefined,
    () => {
      homes += 1;
    },
  );
  return homes;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a sender done with its device (D661)", () => {
  it("stays where it serves another device: a second person's cast taken, the first person's page done", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    await takenAs(receiver, 14);
    expect(homesAt(receiver, { type: "done", deviceId: 12 })).toBe(0);
    // The first cast was stopped as the second came, the second's never.
    expect(receiver.stops()).toBe(1);
    expect(receiver.notes).toContain(
      "a sender is done with device 12: it serves device 14, staying",
    );
  });

  it("stops its cast and goes home where it serves the device named", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    expect(homesAt(receiver, { type: "done", deviceId: 12 })).toBe(1);
    expect(receiver.stops()).toBe(1);
    expect(receiver.notes).toContain(
      "a sender is done with device 12: the device it serves, going home",
    );
  });

  it("goes home where it takes no cast, a device named or not", () => {
    expect(homesAt(receiverOf(), { type: "done", deviceId: 12 })).toBe(1);
    const unnamed = receiverOf();
    expect(homesAt(unnamed, { type: "done" })).toBe(1);
    expect(unnamed.notes).toContain("a sender is done: it takes no cast, going home");
  });

  it("stays where a sender names no device while it takes a cast", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 14);
    expect(homesAt(receiver, { type: "done" })).toBe(0);
    expect(receiver.stops()).toBe(0);
  });

  it("goes home at a done naming no device once the core ended the cast it took, or it failed", async () => {
    const ended = receiverOf();
    await takenAs(ended, 14);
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
