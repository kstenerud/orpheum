// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isCastSessionLost } from "./cast-session-lost.ts";
import { castToAGoogleCastDevice, endCastSessionOf } from "./google-cast.ts";
import { LiveProvider } from "./live.tsx";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import {
  bodyField,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer } from "./test-together.ts";

/** Chrome, by its client hints, as Chrome on Android gives them. */
function givenChrome(): void {
  Object.defineProperty(navigator, "userAgentData", {
    configurable: true,
    value: { brands: [{ brand: "Google Chrome", version: "142" }] },
  });
}

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  Reflect.deleteProperty(navigator, "userAgentData");
  vi.unstubAllGlobals();
});

/** A CastSession of the SDK's on the Chromecast: whether a page linked it, and its ends asked. */
interface FakeRunningSession {
  readonly session: object;
  /** Whether a page has read its device, as linking it does (cast-sdk.ts's channelOf). */
  readonly isLinked: () => boolean;
  /** How many times a page ended it. */
  readonly ends: () => number;
  /** What each end asked, endSession's stopCasting: true stops the receiver application. */
  readonly endedWith: readonly unknown[];
  /** The messages a page sent its receiver. */
  readonly said: readonly unknown[];
}

/** A running session on "Living room TV" of the receiver application appId, the loader's by default. */
function runningSession(appId = "ABCD1234"): FakeRunningSession {
  let isLinked = false;
  let ends = 0;
  const endedWith: unknown[] = [];
  const said: unknown[] = [];
  const session = {
    getCastDevice: () => {
      isLinked = true;
      return { friendlyName: "Living room TV" };
    },
    sendMessage: async (_namespace: unknown, message: unknown) => {
      said.push(message);
      await Promise.resolve();
    },
    addMessageListener: () => undefined,
    getApplicationMetadata: () => ({ applicationId: appId, name: "Orpheum" }),
    endSession: (stopCasting: unknown) => {
      ends += 1;
      endedWith.push(stopCasting);
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  return { session, isLinked: () => isLinked, ends: () => ends, endedWith, said };
}

/**
 * The sender SDK as a page of the loader's origin finds it loaded again, or come back from the
 * background: Chrome holds a session of the receiver application this origin left running, current
 * from the start, which the test resumes as a new object, ends or loses.
 */
function givenRunningCastSdk(first: FakeRunningSession): {
  /** The SDK hands the page session, as Chrome does a session it gave up and joined again. */
  readonly resume: (session: FakeRunningSession) => void;
  /** The current session's device lost: the SDK says it ended alone (D552 §5). */
  readonly vanish: () => void;
  /** The person's Stop in Chrome's own Cast control. */
  readonly endFromChrome: () => void;
  /** The application ids the context was set to. */
  readonly appIds: unknown[];
  readonly requests: () => number;
} {
  let current: unknown = first.session;
  let requests = 0;
  const appIds: unknown[] = [];
  const stateListeners: ((event: unknown) => void)[] = [];
  const say = (sessionState: string): void => {
    for (const listener of [...stateListeners]) {
      listener({ sessionState });
    }
  };
  const context = {
    setOptions: (options: unknown) => {
      appIds.push(Reflect.get(options as object, "receiverApplicationId"));
    },
    requestSession: async () => {
      requests += 1;
      await Promise.resolve();
    },
    getCurrentSession: () => current,
    addEventListener: (_type: unknown, listener: (event: unknown) => void) => {
      stateListeners.push(listener);
    },
    removeEventListener: (_type: unknown, listener: (event: unknown) => void) => {
      const at = stateListeners.indexOf(listener);
      if (at !== -1) {
        stateListeners.splice(at, 1);
      }
    },
  };
  vi.stubGlobal("cast", {
    framework: {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContext: { getInstance: () => context },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContextEventType: { SESSION_STATE_CHANGED: "sessionstatechanged" },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      SessionState: {
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_STARTED: "SESSION_STARTED",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_RESUMED: "SESSION_RESUMED",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_ENDING: "SESSION_ENDING",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_ENDED: "SESSION_ENDED",
      },
    },
  });
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
  vi.stubGlobal("chrome", { cast: { AutoJoinPolicy: { ORIGIN_SCOPED: "origin_scoped" } } });
  return {
    resume: (next) => {
      current = next.session;
      say("SESSION_RESUMED");
    },
    vanish: () => {
      current = null;
      say("SESSION_ENDED");
    },
    endFromChrome: () => {
      say("SESSION_ENDING");
      current = null;
      say("SESSION_ENDED");
    },
    appIds,
    requests: () => requests,
  };
}

/** The cast this device sends to the Chromecast, as the live connection says it. */
const sentToTheChromecast = {
  castId: 9,
  receiverDeviceId: 12,
  receiverName: "Living room TV",
  fileId: 4,
  itemName: "A film",
  durationMs: 0,
  isAccepted: true,
  isGuestReceiver: true,
};

describe("the Cast session of a cast this device sends, rejoined (the owner, 2026-11-27)", () => {
  afterEach(() => {
    act(() => {
      endCastSessionOf(9); // the link is the page's: the next test's page starts with none
    });
  });

  /** A page of the loader's, loaded again, the live connection saying it sends the Chromecast's cast. */
  async function loadedAgain(answers: Answers, heard: Heard[] = []): Promise<void> {
    const server = fakeTogetherServer();
    givenChrome();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastsKeptOnEveryPage />
        </LiveProvider>,
        {
          ...servedBy(answers, heard, "token"),
          openTogetherSocket: server.openSocket,
          // The loader's page names its receiver application.
          castReceiverAppId: "ABCD1234",
        },
      ),
    );
    await server.accept();
    await server.say({ type: "sending", sending: sentToTheChromecast });
  }

  /**
   * Ends the linked session as a cast its device did not take does: the linked one is left, its
   * receiver told it is done (D686 §2).
   */
  async function endTheLinked(): Promise<void> {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => {
        endCastSessionOf(9);
      });
      await vi.advanceTimersByTimeAsync(1_000);
    } finally {
      vi.useRealTimers();
    }
  }

  it("links the Chromecast's session again on a page loaded again, opening no picker", async () => {
    const first = runningSession();
    const sdk = givenRunningCastSdk(first);
    await loadedAgain({});
    await settleUntil(first.isLinked);
    expect(sdk.appIds).toEqual(["ABCD1234"]);
    expect(sdk.requests()).toBe(0);
    await endTheLinked();
    expect(first.ends()).toBe(1);
  });

  it("follows the session Chrome hands back as a new object, ending no cast and saying no session lost", async () => {
    const heard: Heard[] = [];
    const first = runningSession();
    const sdk = givenRunningCastSdk(first);
    await loadedAgain({}, heard);
    await settleUntil(first.isLinked);
    const second = runningSession();
    await act(async () => {
      sdk.resume(second);
      await Promise.resolve();
    });
    await settleUntil(second.isLinked);
    expect(isCastSessionLost(9)).toBe(false);
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/9/end")).toBe(false);
    await endTheLinked();
    expect(second.ends()).toBe(1);
    expect(first.ends()).toBe(0);
  });

  it("rejoins a session lost and resumed, the loss a hint only until then (D553 §5)", async () => {
    const heard: Heard[] = [];
    const first = runningSession();
    const sdk = givenRunningCastSdk(first);
    await loadedAgain({}, heard);
    await settleUntil(first.isLinked);
    await act(async () => {
      sdk.vanish();
      await Promise.resolve();
    });
    await settleUntil(() => isCastSessionLost(9));
    const second = runningSession();
    await act(async () => {
      sdk.resume(second);
      await Promise.resolve();
    });
    await settleUntil(second.isLinked);
    expect(isCastSessionLost(9)).toBe(false);
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/9/end")).toBe(false);
    await endTheLinked();
    expect(second.ends()).toBe(1);
  });

  it("still ends the cast as stopped when the rejoined session is stopped from Chrome's own Cast control (D553 §1)", async () => {
    const heard: Heard[] = [];
    const first = runningSession();
    const sdk = givenRunningCastSdk(first);
    await loadedAgain(
      { "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }] },
      heard,
    );
    await settleUntil(first.isLinked);
    const second = runningSession();
    await act(async () => {
      sdk.resume(second);
      await Promise.resolve();
    });
    await settleUntil(second.isLinked);
    await act(async () => {
      sdk.endFromChrome();
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    const ended = heard.filter((each) => each.methodAndPath === "POST /me/casts/9/end");
    expect(ended.map((each) => bodyField(each, "reason"))).toEqual(["stopped"]);
  });
});

describe("a Cast session the page holds while the server says this device sends no cast (D634)", () => {
  afterEach(() => {
    act(() => {
      endCastSessionOf(9); // the link is the page's: the next test's page starts with none
    });
  });

  /** A page of the loader's, its live connection opened and not yet told anything. */
  async function aPage(): Promise<FakeTogetherServer> {
    const server = fakeTogetherServer();
    givenChrome();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastsKeptOnEveryPage />
        </LiveProvider>,
        {
          ...servedBy({}, [], "token"),
          openTogetherSocket: server.openSocket,
          castReceiverAppId: "ABCD1234",
        },
      ),
    );
    await server.accept();
    return server;
  }

  /** The server's word as a connection opens, what this device sends (sending), then the devices. */
  async function told(server: FakeTogetherServer, sending?: object): Promise<void> {
    await server.say(sending === undefined ? { type: "sending" } : { type: "sending", sending });
    await server.say({
      type: "devices",
      deviceIds: [1, 12],
      inFrontDeviceIds: [1],
      receivingDeviceIds: [],
    });
  }

  /** The network loses the live connection, and the page, shown again, connects anew at once. */
  async function lostAndBack(server: FakeTogetherServer): Promise<void> {
    await server.drop();
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await server.accept();
  }

  it("ends the session of a page come up holding one, as the server first says it sends no cast", async () => {
    const orphan = runningSession();
    givenRunningCastSdk(orphan);
    const server = await aPage();
    await told(server);
    await settleUntil(() => orphan.ends() === 1);
  });

  it("tells the orphan's receiver it is done, naming no device it does not know, and leaves the session without stopping the receiver application (D661)", async () => {
    const orphan = runningSession();
    givenRunningCastSdk(orphan);
    const server = await aPage();
    await told(server);
    await settleUntil(() => orphan.ends() === 1);
    expect(orphan.said).toEqual([{ type: "done" }]);
    expect(orphan.endedWith).toEqual([false]);
  });

  it("tells a rejoined cast's receiver it is done with the device the live connection named, as the cast is over (D661)", async () => {
    const session = runningSession();
    givenRunningCastSdk(session);
    const server = await aPage();
    await told(server, sentToTheChromecast);
    await settleUntil(session.isLinked);
    await told(server);
    await settleUntil(() => session.ends() >= 1);
    // Held still by the fake SDK, it is then an orphan too, finished with again naming no device.
    expect(session.said[0]).toEqual({ type: "done", deviceId: 12 });
    expect(session.endedWith.every((stopCasting) => stopCasting === false)).toBe(true);
  });

  // A move took the cast along to another device of the person's, which sends it now (D871 §6): the
  // page lets go of its session telling the receiver nothing, so the Chromecast plays on.
  it("lets go of a cast's session that went on from another device, telling its receiver nothing it is done with (D871 §6)", async () => {
    const session = runningSession();
    givenRunningCastSdk(session);
    const server = await aPage();
    await told(server, sentToTheChromecast);
    await settleUntil(session.isLinked);
    await server.say({ type: "sending", movedOn: { castId: 9 } });
    await settleUntil(() => session.ends() >= 1);
    // Held still by the fake SDK, it is then an orphan too, whose done names no device: the
    // receiver, serving a cast, stays (regular-cast.ts).
    expect(session.said).not.toContainEqual({ type: "done", deviceId: 12 });
    expect(session.endedWith.every((stopCasting) => stopCasting === false)).toBe(true);
  });

  it("ends none before the server's first word, the page's own being none yet", async () => {
    const orphan = runningSession();
    givenRunningCastSdk(orphan);
    const server = await aPage();
    await server.say({ type: "pong", tMono: 1 }); // heard from, but not told what it sends
    expect(orphan.ends()).toBe(0);
    await told(server);
    await settleUntil(() => orphan.ends() === 1);
  });

  it("ends none while the connection is down, its word kept from before; ends it on the word after", async () => {
    const orphan = runningSession();
    const sdk = givenRunningCastSdk(orphan);
    sdk.vanish(); // none held yet
    const server = await aPage();
    await told(server);
    await server.drop();
    // Chrome hands the page the session it kept while the page was away, the server unheard.
    await act(async () => {
      sdk.resume(orphan);
      await Promise.resolve();
    });
    expect(orphan.ends()).toBe(0);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await server.accept();
    expect(orphan.ends()).toBe(0); // connected again, but not told yet
    await told(server);
    await settleUntil(() => orphan.ends() === 1);
  });

  it("ends the session of a cast that ended while the connection was down, on the word after", async () => {
    const session = runningSession();
    givenRunningCastSdk(session);
    const server = await aPage();
    await told(server, sentToTheChromecast);
    await settleUntil(session.isLinked);
    await lostAndBack(server);
    expect(session.ends()).toBe(0);
    await told(server);
    await settleUntil(() => session.ends() >= 1);
  });

  it("ends none of a cast the live connection says this device sends, rejoining it", async () => {
    const session = runningSession();
    givenRunningCastSdk(session);
    const server = await aPage();
    await told(server, sentToTheChromecast);
    await settleUntil(session.isLinked);
    await lostAndBack(server);
    await told(server, sentToTheChromecast);
    expect(session.ends()).toBe(0);
  });

  it("never ends a session of another receiver application", async () => {
    const other = runningSession("OTHER999");
    givenRunningCastSdk(other);
    const server = await aPage();
    await told(server);
    await lostAndBack(server);
    await told(server);
    expect(other.ends()).toBe(0);
  });

  it("ends none of a cast being opened, its session there before the server knows the cast", async () => {
    const picked = runningSession();
    givenRunningCastSdk(picked);
    const server = await aPage();
    let refuseGrant: (cause: Error) => void = () => undefined;
    const abandon = new AbortController();
    const opened = castToAGoogleCastDevice(
      servedBy({}, [], "token").api,
      {
        appId: "ABCD1234",
        askGrant: async () =>
          await new Promise<string>((_resolve, reject) => {
            refuseGrant = reject;
          }),
        discovery: {
          clientApi: "https://discovery.example/api",
          coreId: "core-1",
          fingerprint: "fp-1",
          clientOrigin: "https://web.example",
        },
      },
      { locator: "locator-1", film: () => undefined, showsLog: false, abandon: abandon.signal },
    );
    await settleUntil(picked.isLinked); // picked: its device's name read
    await told(server);
    await lostAndBack(server);
    await told(server);
    expect(picked.ends()).toBe(0);
    abandon.abort();
    refuseGrant(new Error("given up"));
    await expect(opened).resolves.toBeUndefined();
  });
});
