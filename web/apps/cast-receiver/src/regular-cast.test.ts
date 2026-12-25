// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import type { GuestAnswer, GuestSteps } from "./guest.ts";
import { ReceiverLog } from "./log.ts";
import { leavesItsStopToItsSenderMs, RegularCasts } from "./regular-cast.ts";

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
  /** Why it stopped each cast it stopped, in order: undefined where it said no why. */
  readonly stoppedFor: (string | undefined)[];
  /** Answers the stopping of each cast it stopped, its end at the core reached. */
  readonly answerTheEnds: () => void;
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
  const stoppedFor: (string | undefined)[] = [];
  const ends: (() => void)[] = [];
  const casts = new RegularCasts(video, log, async (_request, steps) => {
    taken.push(steps);
    await Promise.resolve();
    return async (why) => {
      stoppedFor.push(why);
      await new Promise<void>((reached) => {
        ends.push(reached);
      });
    };
  });
  const answerTheEnds = (): void => {
    for (const reached of ends) {
      reached();
    }
  };
  return { casts, taken, notes, stops: () => stoppedFor.length, stoppedFor, answerTheEnds };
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

  it("answers a done nothing, going home at once: the core tells the page whether to stop (D686 §3)", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    const answers: GuestAnswer[] = [];
    let homes = 0;
    receiver.casts.heard(
      { type: "done", deviceId: 12 },
      (said) => answers.push(said),
      () => {
        homes += 1;
      },
    );
    expect(homes).toBe(1);
    expect(answers).toStrictEqual([]);
  });
});

describe("a cast taken over by another sender's (D804)", () => {
  // Staging, 2026-12-23: the Mac took the TV from the phone, whose cast the core ended only after the
  // TV's 20 s of silence.
  it("stops the cast it takes as taken by another as it takes the new one, which a sender's done does not", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    await takenAs(receiver, 14);
    expect(receiver.stoppedFor).toEqual(["takenByAnother"]);
    expect(receiver.taken).toHaveLength(2);
    expect(homesAt(receiver, { type: "done", deviceId: 14 })).toBe(1);
    expect(receiver.stoppedFor).toEqual(["takenByAnother", undefined]);
  });
});

describe("the Cast platform's Stop (D851 §2)", () => {
  // The owner, 2026-12-25: a beta tester's cast notification's Stop did nothing; every Cast app's
  // Stop stops at once.
  it("ends the cast it takes as stopped, and goes home once that end is answered", async () => {
    const receiver = receiverOf();
    await takenAs(receiver, 12);
    let homes = 0;
    receiver.casts.stopped(() => {
      homes += 1;
    });
    expect(receiver.stoppedFor).toEqual(["stopped"]);
    await Promise.resolve();
    expect(homes).toBe(0);
    receiver.answerTheEnds();
    await vi.waitFor(() => {
      expect(homes).toBe(1);
    });
    // Its cast is stopped once: a sender's done after finds none to stop.
    expect(homesAt(receiver, { type: "done", deviceId: 12 })).toBe(1);
    expect(receiver.stoppedFor).toEqual(["stopped"]);
  });

  it("goes home at once where it takes no cast", () => {
    const receiver = receiverOf();
    let homes = 0;
    receiver.casts.stopped(() => {
      homes += 1;
    });
    expect(homes).toBe(1);
    expect(receiver.notes).toContain("the Cast platform's Stop: it takes no cast, going home");
  });
});

// The owner, 2026-12-25: the cast notification and the Google Home app name the film (D851 §3).
describe("each film of a cast taken, named for CAF's media session (D851 §3)", () => {
  it("hands each cast it takes the naming and the moves it was given (D858)", async () => {
    const receiver = receiverOf();
    const named: number[] = [];
    const moved: string[] = [];
    receiver.casts.tellsMediaSession({
      names: (film) => named.push(film.playbackId),
      moves: (moves) => {
        moves.next?.();
      },
    });
    await takenAs(receiver, 4);
    receiver.taken[0]?.onFilm?.({ playbackId: 9 } as Parameters<
      NonNullable<GuestSteps["onFilm"]>
    >[0]);
    receiver.taken[0]?.onMoves?.({ next: () => moved.push("next") });
    expect(named).toEqual([9]);
    expect(moved).toEqual(["next"]);
  });
});

describe("a cast whose guest's part ended (D518 §2)", () => {
  /** A receiver whose cast, taken as device 12, the core ended; homes counts its going home. */
  async function partEnded(): Promise<{ receiver: Receiver; homes: () => number }> {
    const receiver = receiverOf();
    let homes = 0;
    const goHome = (): void => {
      homes += 1;
    };
    receiver.casts.heard(launch, () => undefined, goHome);
    await vi.waitFor(() => {
      expect(receiver.taken.length).toBeGreaterThan(0);
    });
    vi.useFakeTimers();
    receiver.taken.at(-1)?.answer({ type: "ready", deviceId: 12 });
    receiver.taken.at(-1)?.goHome();
    return { receiver, homes: () => homes };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves its stopping to its sender's page for two seconds, then goes home (D686 §3)", async () => {
    const { receiver, homes } = await partEnded();
    vi.advanceTimersByTime(leavesItsStopToItsSenderMs - 1);
    expect(homes()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(homes()).toBe(1);
    expect(receiver.notes).toContain("no sender stopped the receiver: going home");
  });

  it("goes home at once at a done in those two seconds", async () => {
    const { receiver, homes } = await partEnded();
    let atDone = 0;
    receiver.casts.heard(
      { type: "done", deviceId: 12 },
      () => undefined,
      () => {
        atDone += 1;
      },
    );
    expect(atDone).toBe(1);
    expect(homes()).toBe(0);
  });

  it("stays where a cast came in those two seconds", async () => {
    const { receiver, homes } = await partEnded();
    receiver.casts.heard(
      launch,
      () => undefined,
      () => undefined,
    );
    vi.advanceTimersByTime(leavesItsStopToItsSenderMs);
    expect(homes()).toBe(0);
    expect(receiver.notes).toContain(
      "no sender stopped the receiver, which takes a cast now: staying",
    );
  });
});
