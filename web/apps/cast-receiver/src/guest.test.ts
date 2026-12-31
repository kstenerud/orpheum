// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";

import { apiPrefix } from "@orpheum/sdk/client";
import { entriesWaitingKey } from "@orpheum/sdk/log-archive";
import type { HeldSession } from "@orpheum/sdk/core-target";
import { type OpenTogetherSocket, noRight, startingTuning } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it, vi } from "vitest";

import { receiverFormats } from "./device.ts";
import { castAsGuest, guestRequestOf, type GuestAnswer } from "./guest.ts";

const reach = {
  clientApi: "https://discovery.example/client/v1",
  coreId: "k7xq2",
  fingerprint: "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw",
  clientOrigin: "https://client.example",
  locator: "the-senders-locator",
};

/** A cast handed on the live connection, as the core sends it. */
function receiveText(castId: number): string {
  return JSON.stringify({
    type: "receive",
    receive: {
      castId,
      membershipCredential: `cast-${String(castId)}`,
      fileId: 7,
      itemName: "film 7",
      fromDeviceId: 2,
      fromDeviceName: "Chrome on Mac",
    },
  });
}

/** The core's welcome on the live connection: the person's devices connected, the guest's among them. */
const welcomeText = JSON.stringify({
  type: "devices",
  deviceIds: [2, 9],
  inFrontDeviceIds: [2],
  receivingDeviceIds: [9],
});

/** A video element that plays nothing. */
const video = {
  addEventListener: () => undefined,
  currentTime: 0,
  paused: true,
  seeking: false,
  readyState: 0,
} as unknown as HTMLVideoElement;

/**
 * A receiver's waits: the short one after it answers its sender, before home, passed at once; the
 * longer one for its cast's end to reach the core never, so the core's answer is what moves it on.
 */
function answersWaitPassesAtOnce(ms: number): Promise<void> {
  return ms <= 1000 ? Promise.resolve() : new Promise(() => undefined);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a sender's launch under a grant (D465 §2)", () => {
  it("is a grant and its core's reach, which holds no session", () => {
    expect(guestRequestOf({ type: "guest", grant: "g", reach })).toEqual({
      grant: "g",
      reach,
      showsLog: false,
    });
    expect(guestRequestOf({ type: "guest", grant: "", reach })).toBeUndefined();
    expect(
      guestRequestOf({ type: "guest", grant: "g", reach: { ...reach, locator: "" } }),
    ).toBeUndefined();
    expect(guestRequestOf({ type: "device", grant: "g", reach })).toBeUndefined();
  });

  it("shows the log on screen only where the sender says so: an older sender, saying nothing, has it hidden", () => {
    const launch = { type: "guest", grant: "g", reach };
    expect(guestRequestOf({ ...launch, showsLog: true })?.showsLog).toBe(true);
    expect(guestRequestOf({ ...launch, showsLog: false })?.showsLog).toBe(false);
    expect(guestRequestOf({ ...launch, showsLog: "yes" })?.showsLog).toBe(false);
    expect(guestRequestOf(launch)?.showsLog).toBe(false);
  });

  it("takes the dynamic range a guest by link's browser keeps for the Chromecast, any other word none (D598 §3)", () => {
    const launch = { type: "guest", grant: "g", reach };
    expect(guestRequestOf({ ...launch, soundRangeMode: "night" })?.soundRangeMode).toBe("night");
    expect(guestRequestOf({ ...launch, soundRangeMode: "light" })?.soundRangeMode).toBe("light");
    expect(guestRequestOf({ ...launch, soundRangeMode: "loud" })?.soundRangeMode).toBeUndefined();
    expect(guestRequestOf(launch)?.soundRangeMode).toBeUndefined();
  });
});

describe("a Google Cast device casting under a grant (D465 §2)", () => {
  /** A core answering the trade with device 9's session, and every other call as unavailable. */
  function guestCore(asked: string[]): (request: Request) => Promise<Response> {
    return async (request) => {
      const path = new URL(request.url).pathname;
      const signedIn = request.headers.get("Authorization") ?? "signed out";
      asked.push(`${request.method} ${path} ${signedIn} ${await request.text()}`);
      if (path.endsWith("/guest-receivers")) {
        const session = { token: "the-guests-token", locator: "the-guests-locator", deviceId: 9 };
        return new Response(JSON.stringify(session), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      // No film starts: what is tested is the cast, not the player.
      return new Response("{}", { status: 503 });
    };
  }

  it("trades its grant, answers which device it is, and takes its cast without pairing, keeping nothing", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    const asked: string[] = [];
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const answers: GuestAnswer[] = [];
    let traded: (() => HeldSession | undefined) | undefined;
    let isClosed = false;
    const stop = await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: (tradedSession) => {
          traded = tradedSession;
          return Promise.resolve({
            fetch: guestCore(asked),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => {
              isClosed = true;
            },
          });
        },
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => undefined,
      },
    );
    // Not ready at the trade: a cast to it is refused until the core has welcomed its connection.
    expect(answers).toEqual([]);
    expect(asked).toEqual(['POST /api/v1/guest-receivers signed out {"grant":"a guest grant"}']);
    // Its later offers are proven by the session the trade gave it.
    expect(traded?.()).toEqual({
      core: { coreId: "k7xq2", fingerprint: reach.fingerprint },
      token: "the-guests-token",
      locator: "the-guests-locator",
    });
    const [live] = sockets;
    live?.onOpen();
    expect(answers).toEqual([]);
    live?.onMessage(welcomeText);
    expect(answers).toEqual([{ type: "ready", deviceId: 9 }]);
    live?.onMessage(welcomeText);
    expect(answers).toHaveLength(1);
    live?.onMessage(receiveText(1));
    await vi.waitFor(() => {
      expect(asked).toContain("POST /api/v1/me/casts/1/accept Bearer the-guests-token ");
    });
    // The sender stops the cast; the core removes the guest's device.
    sockets[1]?.onMessage(JSON.stringify({ type: "ended", reason: "stopped" }));
    void stop?.();
    expect(isClosed).toBe(true);
    expect(asked.some((each) => each.includes("/pairings"))).toBe(false);
    // Only the log's entries wait, for an upload (D901 §3).
    expect([...storage.keys()].filter((key) => key !== entriesWaitingKey)).toEqual([]);
  });

  // A television's failures lived on its own screen alone (D590 §4); they are uploaded every 30 s
  // as the web client's are (D901 §5).
  it("sends its failures to the core's log by the guest's session while it casts, and none after", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The upload's interval alone is the test's to move; the receiver's are loaded with it faked.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.resetModules();
    localStorage.clear();
    const { castAsGuest } = await import("./guest.ts");
    const { reportFailure } = await import("@orpheum/sdk/problem");
    const { uploadEveryMs } = await import("@orpheum/sdk/log-archive");
    const asked: string[] = [];
    const stop = await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore(asked),
            openSocket: () => ({ send: () => undefined, close: () => undefined }),
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: () => undefined,
        goHome: () => undefined,
      },
    );
    reportFailure(new Error("the player failed: decode"), "a test", { code: "decode", fileId: 7 });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    await vi.waitFor(() => {
      expect(asked.filter((each) => each.includes("/client-log-archives"))).toHaveLength(1);
    });
    const [sent] = asked.filter((each) => each.includes("/client-log-archives"));
    expect(sent).toMatch(/^POST \/api\/v1\/client-log-archives Bearer the-guests-token /u);
    expect(sent).toContain('"code":"decode"');
    expect(sent).toContain('"fileId":7');
    void stop?.();
    reportFailure(new Error("after the cast"), "a test");
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(asked.filter((each) => each.includes("after the cast"))).toEqual([]);
  });

  it("answers that it failed where the core refuses its live connection before welcoming it", async () => {
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const answers: GuestAnswer[] = [];
    let isClosed = false;
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore([]),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => {
              isClosed = true;
            },
          }),
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => undefined,
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(JSON.stringify({ type: "signedOut" }));
    expect(answers).toHaveLength(1);
    expect(answers[0]?.type).toBe("failed");
    expect(isClosed).toBe(true);
  });

  it("says its cast is over once the core refuses its device after its cast, so a sender's done naming no device sends it home (D661)", async () => {
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const answers: GuestAnswer[] = [];
    let overs = 0;
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore([]),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => undefined,
        onOver: () => {
          overs += 1;
        },
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(welcomeText);
    expect(overs).toBe(0);
    // Its cast ended, the core removes the guest's device and refuses it.
    sockets[0]?.onMessage(JSON.stringify({ type: "signedOut" }));
    expect(answers).toEqual([{ type: "ready", deviceId: 9 }]);
    expect(overs).toBe(1);
  });

  // D675 §9: no cast of this receiver's version can go on, so it says why and the TV goes idle.
  it("refused for its version, before it was ready or after, tells its sender so and goes home", async () => {
    for (const isWelcomed of [false, true]) {
      const sockets: Parameters<OpenTogetherSocket>[0][] = [];
      const answers: GuestAnswer[] = [];
      let wentHome = 0;
      await castAsGuest(
        { grant: "a guest grant", reach, showsLog: false },
        {
          reach: () =>
            Promise.resolve({
              fetch: guestCore([]),
              openSocket: (listeners) => {
                sockets.push(listeners);
                return { send: () => undefined, close: () => undefined };
              },
              close: () => undefined,
            }),
          video,
          note: () => undefined,
          answer: (answer) => answers.push(answer),
          goHome: () => {
            wentHome += 1;
          },
          waitMs: answersWaitPassesAtOnce,
        },
      );
      sockets[0]?.onOpen();
      if (isWelcomed) {
        sockets[0]?.onMessage(welcomeText);
      }
      sockets[0]?.onClose(1008, "versionMismatch");
      await vi.waitFor(() => {
        expect(answers.at(-1)).toMatchObject({ type: "failed", code: "versionMismatch" });
        expect(answers).toHaveLength(isWelcomed ? 2 : 1);
        expect(wentHome).toBe(1);
      });
    }
  });

  // The owner, 2026-12-11: its sender is told by the core at once, not after the cast's 20 s of silence.
  it("refused for its version with a cast taken, ends that cast at the core before it tells its sender", async () => {
    const asked: string[] = [];
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    let wentHome = 0;
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore(asked),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: (answer) => asked.push(`answer ${answer.type}`),
        goHome: () => {
          wentHome += 1;
        },
        waitMs: answersWaitPassesAtOnce,
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(welcomeText);
    sockets[0]?.onMessage(receiveText(1));
    await vi.waitFor(() => {
      expect(asked).toContain("POST /api/v1/me/casts/1/accept Bearer the-guests-token ");
    });
    sockets[0]?.onClose(1008, "versionMismatch");
    await vi.waitFor(() => {
      expect(wentHome).toBe(1);
    });
    const ending = asked.filter(
      (each) => each.includes("/end") || each.startsWith("answer failed"),
    );
    expect(ending).toEqual([
      'POST /api/v1/me/casts/1/end Bearer the-guests-token {"reason":"receiverRefusedForVersion"}',
      "answer failed",
    ]);
  });

  it("refused for its version, its cast's end unanswered by the core, tells its sender after a bounded wait", async () => {
    const asked: string[] = [];
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const core = guestCore(asked);
    let passEndsWait: () => void = () => undefined;
    let wentHome = 0;
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: (request: Request) =>
              new URL(request.url).pathname.endsWith("/end")
                ? new Promise<Response>(() => undefined) // the core never answers the end
                : core(request),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: (answer) => asked.push(`answer ${answer.type}`),
        goHome: () => {
          wentHome += 1;
        },
        waitMs: (ms) =>
          ms > 1000
            ? new Promise((resolve) => {
                passEndsWait = resolve;
              })
            : Promise.resolve(),
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(welcomeText);
    sockets[0]?.onMessage(receiveText(1));
    await vi.waitFor(() => {
      expect(asked).toContain("POST /api/v1/me/casts/1/accept Bearer the-guests-token ");
    });
    sockets[0]?.onClose(1008, "versionMismatch");
    await Promise.resolve();
    expect(asked).not.toContain("answer failed");
    passEndsWait();
    await vi.waitFor(() => {
      expect(wentHome).toBe(1);
    });
    expect(asked.at(-1)).toBe("answer failed");
  });

  // The device walk of 2026-12-11: the phone heard no answer, the TV gone home at once after it, which
  // ends the Cast channel the answer goes on, and CAF says nothing of a message's delivery.
  it("refused for its version, stays a bounded wait after it answers its sender before it goes home", async () => {
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const answers: GuestAnswer[] = [];
    const waits: number[] = [];
    let passWait: () => void = () => undefined;
    let wentHome = 0;
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore([]),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => {
          wentHome += 1;
        },
        waitMs: (ms) => {
          waits.push(ms);
          return new Promise((resolve) => {
            passWait = resolve;
          });
        },
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(welcomeText);
    sockets[0]?.onClose(1008, "versionMismatch");
    await vi.waitFor(() => {
      expect(answers.at(-1)).toMatchObject({ type: "failed", code: "versionMismatch" });
    });
    await Promise.resolve();
    expect(wentHome).toBe(0); // its answer still on its way
    expect(waits.at(-1)).toBe(1000);
    passWait();
    await vi.waitFor(() => {
      expect(wentHome).toBe(1);
    });
  });

  it("refused for another reason, says no version: a plain failure, as before", async () => {
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const answers: GuestAnswer[] = [];
    await castAsGuest(
      { grant: "a guest grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: guestCore([]),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => undefined,
          }),
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => undefined,
      },
    );
    sockets[0]?.onOpen();
    sockets[0]?.onClose(1008, "signedOut");
    expect(answers).toHaveLength(1);
    expect(answers[0]).not.toHaveProperty("code");
  });

  it("answers why where the trade is refused, and closes its way to the core", async () => {
    const answers: GuestAnswer[] = [];
    let isClosed = false;
    const stop = await castAsGuest(
      { grant: "a traded grant", reach, showsLog: false },
      {
        reach: () =>
          Promise.resolve({
            fetch: () =>
              Promise.resolve(
                new Response(JSON.stringify({ title: "the grant is not valid" }), {
                  status: 401,
                  headers: { "Content-Type": "application/problem+json" },
                }),
              ),
            openSocket: () => ({ send: () => undefined, close: () => undefined }),
            close: () => {
              isClosed = true;
            },
          }),
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => undefined,
      },
    );
    expect(stop).toBeUndefined();
    expect(answers).toHaveLength(1);
    expect(answers[0]?.type).toBe("failed");
    expect(isClosed).toBe(true);
  });
});

describe("a Google Cast device taking the part of a Watch Together guest by link (D518)", () => {
  /** The capabilities a Watch Together guest's membership holds (x-orpheum-capability). */
  const membersCapabilities = new Set(["member", "none", "media"]);

  /** Each route a guest's membership may call, as its method and a pattern its path matches. */
  function membersRoutes(): readonly RegExp[] {
    const document: unknown = JSON.parse(
      readFileSync(path.join(import.meta.dirname, "../../../../api/openapi.json"), "utf8"),
    );
    const routes: string[] = [];
    for (const [template, operations] of Object.entries(
      Reflect.get(document as object, "paths") as object,
    )) {
      for (const [method, operation] of Object.entries(operations as object)) {
        const capability: unknown = Reflect.get(operation as object, "x-orpheum-capability");
        if (typeof capability === "string" && membersCapabilities.has(capability)) {
          routes.push(`${method.toUpperCase()} ${template}`);
        }
      }
    }
    return routes.map((route) => new RegExp(`^${route.replaceAll(/\{[^/}]+\}/gu, "[^/]+")}$`, "u"));
  }

  /**
   * A core answering the trade with the guest's membership, refusing every route a guest's
   * membership may not call (each kept in refused), and starting no film.
   */
  function membersCore(
    asked: string[],
    refused: string[],
  ): (request: Request) => Promise<Response> {
    const routes = membersRoutes();
    return async (request) => {
      const apiPath = new URL(request.url).pathname.slice(apiPrefix.length);
      const signedIn = request.headers.get("Authorization") ?? "signed out";
      asked.push(`${request.method} ${apiPath} ${signedIn} ${await request.text()}`);
      if (!routes.some((route) => route.test(`${request.method} ${apiPath}`))) {
        refused.push(`${request.method} ${apiPath}`);
        return new Response("{}", { status: 403 });
      }
      if (apiPath === "/guest-receivers") {
        const part = {
          locator: "the-memberships-locator",
          membershipCredential: "the-guests-membership",
          togetherSessionId: 1,
        };
        return new Response(JSON.stringify(part), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (apiPath === "/client-log-archives") {
        return new Response(null, { status: 204 });
      }
      // No film starts: what is tested is the part, not the player.
      return new Response("{}", { status: 503 });
    };
  }

  /** The session's welcome of the Chromecast, device 12 of the guest's membership, a follower. */
  const welcomeOfThePart = {
    type: "welcome",
    rights: noRight,
    tuning: startingTuning,
    seq: 1,
    sessionId: 1,
    memberId: 2,
    deviceId: 12,
    group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
    roster: [
      { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video", isLeader: true }] },
      {
        id: 2,
        name: "Gran",
        devices: [
          { id: 8, role: "video" },
          { id: 12, role: "video" },
        ],
      },
    ],
  };

  /** The group playing film 7, told the Chromecast as its session tells each follower. */
  function groupPlays(state: "playing" | "paused"): string {
    const group = { state, positionMs: 5000, rate: 1, fileId: 7, event: "leaderPlays" };
    return JSON.stringify({ type: "group", seq: 2, group });
  }

  /** A cast under a Watch Together guest's grant: what it asked and answered, and where it went. */
  interface CastPart {
    readonly asked: string[];
    readonly refused: string[];
    readonly answers: GuestAnswer[];
    readonly socket: () => Parameters<OpenTogetherSocket>[0] | undefined;
    readonly traded: () => HeldSession | undefined;
    readonly wentHome: () => number;
    readonly isClosed: () => boolean;
  }

  /** Casts under a Watch Together guest's grant, by cast: guest.ts's castAsGuest, or one loaded again. */
  async function castAsTheGuestsPart(cast = castAsGuest): Promise<CastPart> {
    const asked: string[] = [];
    const refused: string[] = [];
    const answers: GuestAnswer[] = [];
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    let traded: (() => HeldSession | undefined) | undefined;
    let wentHome = 0;
    let isClosed = false;
    await cast(
      { grant: "a Watch Together guest's grant", reach, showsLog: false },
      {
        reach: (tradedSession) => {
          traded = tradedSession;
          return Promise.resolve({
            fetch: membersCore(asked, refused),
            openSocket: (listeners) => {
              sockets.push(listeners);
              return { send: () => undefined, close: () => undefined };
            },
            close: () => {
              isClosed = true;
            },
          });
        },
        video,
        note: () => undefined,
        answer: (answer) => answers.push(answer),
        goHome: () => {
          wentHome += 1;
        },
        waitMs: answersWaitPassesAtOnce,
      },
    );
    return {
      asked,
      refused,
      answers,
      socket: () => sockets[0],
      traded: () => traded?.(),
      wentHome: () => wentHome,
      isClosed: () => isClosed,
    };
  }

  it("takes their part by their membership's credential, signed in as no one, ready once welcomed, and asks for the group's film as the guest does", async () => {
    const part = await castAsTheGuestsPart();
    expect(part.answers).toEqual([]);
    // Its later offers are proven by the membership, under the locator the trade answered.
    expect(part.traded()).toEqual({
      core: { coreId: "k7xq2", fingerprint: reach.fingerprint },
      token: "the-guests-membership",
      locator: "the-memberships-locator",
    });
    part.socket()?.onOpen();
    part.socket()?.onMessage(JSON.stringify(welcomeOfThePart));
    expect(part.answers).toEqual([{ type: "ready", deviceId: 12 }]);
    part.socket()?.onMessage(groupPlays("playing"));
    const formats = JSON.stringify({ playableFormats: receiverFormats() });
    await vi.waitFor(() => {
      expect(part.asked).toContain(
        `POST /together/playback Bearer the-guests-membership ${formats}`,
      );
    });
    expect(part.wentHome()).toBe(0);
  });

  it("goes home, its part let go of, as the guest is removed or the session ends (D518 §2)", async () => {
    for (const reason of ["ejected", "hostEnded"]) {
      const part = await castAsTheGuestsPart();
      part.socket()?.onOpen();
      part.socket()?.onMessage(JSON.stringify(welcomeOfThePart));
      part.socket()?.onMessage(JSON.stringify({ type: "ended", reason }));
      expect(part.wentHome()).toBe(1);
      expect(part.isClosed()).toBe(true);
      expect(part.answers).toHaveLength(1);
    }
  });

  // D675 §9: the guest's part refused for its version, before the welcome or after.
  it("refused for its version, tells its sender so and goes home, welcomed or not", async () => {
    for (const isWelcomed of [false, true]) {
      const part = await castAsTheGuestsPart();
      part.socket()?.onOpen();
      if (isWelcomed) {
        part.socket()?.onMessage(JSON.stringify(welcomeOfThePart));
      }
      part.socket()?.onMessage(
        JSON.stringify({
          type: "error",
          error: { code: "versionMismatch", message: "m" },
          endsConnection: true,
        }),
      );
      expect(part.answers.at(-1)).toMatchObject({ type: "failed", code: "versionMismatch" });
      expect(part.isClosed()).toBe(true);
      await vi.waitFor(() => {
        expect(part.wentHome()).toBe(1);
      });
    }
  });

  it("answers that it failed where its part ends before the session welcomed it", async () => {
    const part = await castAsTheGuestsPart();
    part.socket()?.onOpen();
    part.socket()?.onMessage(JSON.stringify({ type: "ended", reason: "ejected" }));
    expect(part.answers).toHaveLength(1);
    expect(part.answers[0]?.type).toBe("failed");
    expect(part.wentHome()).toBe(0);
    expect(part.isClosed()).toBe(true);
  });

  it("asks for no route the core refuses a guest's membership, and sends its failures by it", async () => {
    // The upload's interval alone is the test's to move; the receiver's are loaded with it faked.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.resetModules();
    localStorage.clear();
    const { castAsGuest: castLoadedAgain } = await import("./guest.ts");
    const { reportFailure } = await import("@orpheum/sdk/problem");
    const { uploadEveryMs } = await import("@orpheum/sdk/log-archive");
    const part = await castAsTheGuestsPart(castLoadedAgain);
    part.socket()?.onOpen();
    part.socket()?.onMessage(JSON.stringify(welcomeOfThePart));
    part.socket()?.onMessage(groupPlays("paused"));
    await vi.waitFor(() => {
      expect(part.asked.some((each) => each.startsWith("POST /together/playback"))).toBe(true);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    part.socket()?.onMessage(JSON.stringify({ type: "ended", reason: "ejected" }));
    expect(part.asked.length).toBeGreaterThan(1);
    expect(part.refused).toEqual([]);
    // Let go of as the part ends: a later failure waits, not sent by a membership that is over. Its
    // part's live connection, untended, is let go of before time passes (its pings unanswered).
    const sentBefore = part.asked.length;
    reportFailure(new Error("after the part"), "a test");
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(part.asked.slice(sentBefore)).toEqual([]);
    // Its failures are sent by the next part's membership, as a guest reports by the grant it holds
    // (D590 §3), what waited with them (D901 §3).
    const next = await castAsTheGuestsPart(castLoadedAgain);
    next.socket()?.onOpen();
    next.socket()?.onMessage(JSON.stringify(welcomeOfThePart));
    reportFailure(new Error("the player failed: decode"), "a test");
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    await vi.waitFor(() => {
      expect(next.asked).toContainEqual(
        expect.stringMatching(
          /^POST \/client-log-archives Bearer the-guests-membership .*after the part.*the player failed: decode/u,
        ),
      );
    });
    expect(next.refused).toEqual([]);
  });
});
