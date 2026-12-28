// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { beginCastAttempt, castAttemptEventsText } from "./cast-attempt-events.ts";
import {
  castSenderScript,
  castSenderScriptAddress,
  channelOf,
  isCancelledByThePerson,
  unreachedDeviceOf,
  onCastSessionJoined,
  openCastSession,
} from "./cast-sdk.ts";
import { castFailedWords } from "./cast-version-stop.ts";
import "./i18n.ts";

/**
 * Puts a Cast context on the page's globals whose requestSession tells its listeners each of states,
 * as Chrome does while the person picks, then fails with code, as the SDK does: a bare string.
 */
function givenARequestFailing(code: string, states: readonly string[], deviceName?: string): void {
  const session =
    deviceName === undefined ? null : { getCastDevice: () => ({ friendlyName: deviceName }) };
  const listeners: ((event: unknown) => void)[] = [];
  const castContext = {
    setOptions: () => undefined,
    getCurrentSession: () => null,
    addEventListener: (_type: unknown, listener: (event: unknown) => void) => {
      listeners.push(listener);
    },
    removeEventListener: () => undefined,
    requestSession: async () => {
      for (const sessionState of states) {
        for (const listener of listeners) {
          listener({ sessionState, session });
        }
      }
      await Promise.resolve();
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the SDK rejects with a string
      throw code;
    },
  };
  Reflect.set(globalThis, "cast", {
    framework: {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContext: { getInstance: () => castContext },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContextEventType: { SESSION_STATE_CHANGED: "sessionstatechanged" },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      SessionState: {
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_STARTING: "SESSION_STARTING",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_START_FAILED: "SESSION_START_FAILED",
      },
    },
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "cast");
  Reflect.deleteProperty(globalThis, "trustedTypes");
});

describe("the Cast sender's script", () => {
  it("is given to the page through a Trusted Types policy naming its address alone, so the page's content policy notes nothing at its load", () => {
    // Staging, 2026-12-08: each load of a page that casts noted "the policy would refuse
    // (require-trusted-types-for): HTMLScriptElement src|https://www.gstatic.com/cv/js/sender/v1/".
    const policies: { name: string; rules: { createScriptURL: (address: string) => string } }[] =
      [];
    Reflect.set(globalThis, "trustedTypes", {
      createPolicy: (name: string, rules: { createScriptURL: (address: string) => string }) => {
        policies.push({ name, rules });
        return {
          createScriptURL: (address: string) => ({ trusted: rules.createScriptURL(address) }),
        };
      },
    });
    expect(castSenderScriptAddress()).toEqual({ trusted: castSenderScript });
    expect(policies.map((policy) => policy.name)).toEqual(["castSender"]);
    expect(() =>
      policies[0]?.rules.createScriptURL("https://elsewhere.example/script.js"),
    ).toThrow();
  });
});

describe("a Cast session asked for", () => {
  it("is the person's own closing of the picker where no device was picked, whatever code Chrome answers", async () => {
    // The owner, 2026-11-18: Chrome's picker found no device, they closed it, and the page said a
    // bug, Chrome having answered session_error: "Since I closed the chrome search dialog myself,
    // it should display nothing in orpheum."
    givenARequestFailing("session_error", []);
    const failure: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(isCancelledByThePerson(failure)).toBe(true);
  });

  it("notes in the attempt's Cast events what Chrome held, the request, and each state Chrome says (VQ482)", async () => {
    givenARequestFailing("session_error", ["SESSION_STARTING", "SESSION_START_FAILED"]);
    beginCastAttempt();
    await openCastSession("ABCD1234").catch(() => undefined);
    expect(castAttemptEventsText()).toMatch(
      /\+\d+ held none; \+\d+ request; \+\d+ SESSION_STARTING none; \+\d+ SESSION_START_FAILED none$/u,
    );
  });

  it("is a failure, not the person's choice, where a device was picked and its session could not start", async () => {
    givenARequestFailing("session_error", ["SESSION_STARTING", "SESSION_START_FAILED"]);
    const failure: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(isCancelledByThePerson(failure)).toBe(false);
  });

  it("says it could not reach the device picked, by the name the SDK gave it starting, where its session could not start (D875 §14)", async () => {
    givenARequestFailing(
      "receiver_unavailable",
      ["SESSION_STARTING", "SESSION_START_FAILED"],
      "Den TV",
    );
    const failure: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(castFailedWords(failure, () => "otherwise")).toBe("Couldn't reach Den TV.");
  });

  it("says it could not reach the Chromecast where the SDK named no device picked (D875 §14)", async () => {
    givenARequestFailing("session_error", ["SESSION_STARTING", "SESSION_START_FAILED"]);
    const failure: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(castFailedWords(failure, () => "otherwise")).toBe("Couldn't reach the Chromecast.");
  });

  it("says nothing of reaching a device where none was picked, the picker closed (D824)", async () => {
    givenARequestFailing("session_error", [], "Den TV");
    const failure: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(unreachedDeviceOf(failure)).toBeUndefined();
  });
});

/**
 * Puts a Cast context on the page's globals as a desktop Chrome left it, as D824 has it, once the
 * page had left its cast and Chrome stopped it: each request answers session_error at once, no
 * device picked, until its options are set afresh, after which a request opens session. options is
 * each setting of them.
 */
function givenAContextLeftStale(session: object): { options: unknown[] } {
  const options: unknown[] = [];
  let isStale = false;
  let current: unknown = null;
  const castContext = {
    setOptions: (set: unknown) => {
      options.push(set);
      isStale = options.length === 1;
    },
    getCurrentSession: () => current,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    requestSession: async () => {
      await Promise.resolve();
      if (isStale) {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the SDK rejects with a string
        throw "session_error";
      }
      current = session;
    },
  };
  Reflect.set(globalThis, "cast", {
    framework: {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContext: { getInstance: () => castContext },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContextEventType: { SESSION_STATE_CHANGED: "sessionstatechanged" },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      SessionState: {
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_STARTING: "SESSION_STARTING",
      },
    },
  });
  return { options };
}

describe("a Cast session asked for after a request failed (D824, VQ550)", () => {
  it("sets the context's options afresh, as a reload does, so the next press opens a session rather than doing nothing", async () => {
    // A beta tester, 2026-12-24: after Chrome's own Stop casting, Orpheum's Cast did nothing until
    // a reload.
    const session = { name: "picked" };
    const { options } = givenAContextLeftStale(session);
    const first: unknown = await openCastSession("ABCD1234").catch((cause: unknown) => cause);
    expect(first).toBeInstanceOf(Error);
    await expect(openCastSession("ABCD1234")).resolves.toBe(session);
    expect(options).toHaveLength(2);
  });

  it("notes for the core's log, with the attempt's Cast events, a failure taken as the picker closed whose code is not Chrome's cancel", async () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    givenAContextLeftStale({});
    beginCastAttempt();
    await openCastSession("ABCD1234").catch(() => undefined);
    expect(debug).toHaveBeenCalledWith(
      "Orpheum:",
      expect.stringMatching(
        /^Cast: a request answered session_error with no device picked, taken as the picker closed: cast events, ms from the ask: \+\d+ held none; \+\d+ request$/u,
      ),
    );
    debug.mockRestore();
  });

  it("notes nothing for the log where Chrome answers its cancel, the person's own choice", async () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    givenARequestFailing("cancel", []);
    await openCastSession("ABCD1234").catch(() => undefined);
    expect(debug).not.toHaveBeenCalled();
    debug.mockRestore();
  });
});

describe("a Cast session the page has without the picker", () => {
  it("is the context's current one, and each one resumed or started with no picker open; a session the picker starts is the picker's alone", async () => {
    const listeners: ((event: unknown) => void)[] = [];
    const say = (sessionState: string): void => {
      for (const listener of [...listeners]) {
        listener({ sessionState });
      }
    };
    const running = { name: "running" };
    const resumed = { name: "resumed" };
    const picked = { name: "picked" };
    const startedLater = { name: "started later" };
    let current: unknown = running;
    const options: unknown[] = [];
    const castContext = {
      setOptions: (set: unknown) => {
        options.push(set);
      },
      getCurrentSession: () => current,
      addEventListener: (_type: unknown, listener: (event: unknown) => void) => {
        listeners.push(listener);
      },
      removeEventListener: (_type: unknown, listener: (event: unknown) => void) => {
        listeners.splice(listeners.indexOf(listener), 1);
      },
      requestSession: async () => {
        current = picked;
        say("SESSION_STARTING");
        say("SESSION_STARTED");
        await Promise.resolve();
      },
    };
    Reflect.set(globalThis, "cast", {
      framework: {
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        CastContext: { getInstance: () => castContext },
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        CastContextEventType: { SESSION_STATE_CHANGED: "sessionstatechanged" },
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SessionState: {
          // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
          SESSION_STARTING: "SESSION_STARTING",
          // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
          SESSION_STARTED: "SESSION_STARTED",
          // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
          SESSION_RESUMED: "SESSION_RESUMED",
        },
      },
    });
    const told: unknown[] = [];
    const stop = onCastSessionJoined("ABCD1234", (session) => {
      told.push(session);
    });
    expect(options).toEqual([{ receiverApplicationId: "ABCD1234", autoJoinPolicy: undefined }]);
    current = resumed;
    say("SESSION_RESUMED");
    await openCastSession("ABCD1234");
    current = startedLater;
    say("SESSION_STARTED");
    stop();
    current = running;
    say("SESSION_RESUMED");
    expect(told).toEqual([running, resumed, startedLater]);
  });
});

/**
 * Puts a Cast context on the page's globals holding session as its current one, whose leave
 * (endSession(false)) Chrome takes only at the takesAt'th asking, and whose stop (endSession(true))
 * at once, ending it with SESSION_ENDED; told is each call made of it, in order; say has its
 * receiver send text on its namespace.
 */
function givenAHeldSession(takesAt: number): {
  session: object;
  told: string[];
  say: (text: string) => void;
} {
  const listeners: ((event: unknown) => void)[] = [];
  const messageListeners: ((namespace: unknown, text: unknown) => void)[] = [];
  const told: string[] = [];
  let current: unknown;
  let leaves = 0;
  const session = {
    getCastDevice: () => ({ friendlyName: "Living room" }),
    sendMessage: async () => {
      await Promise.resolve();
    },
    addMessageListener: (
      _namespace: unknown,
      listener: (namespace: unknown, text: unknown) => void,
    ) => {
      messageListeners.push(listener);
    },
    removeMessageListener: (
      _namespace: unknown,
      listener: (namespace: unknown, text: unknown) => void,
    ) => {
      messageListeners.splice(messageListeners.indexOf(listener), 1);
    },
    endSession: (isStopping: boolean) => {
      told.push(`endSession(${String(isStopping)})`);
      leaves += isStopping ? 0 : 1;
      if (isStopping || leaves === takesAt) {
        current = null;
        for (const listener of [...listeners]) {
          listener({ sessionState: "SESSION_ENDED" });
        }
      }
    },
  };
  current = session;
  const castContext = {
    setOptions: () => undefined,
    getCurrentSession: () => current,
    addEventListener: (_type: unknown, listener: (event: unknown) => void) => {
      listeners.push(listener);
    },
    removeEventListener: (_type: unknown, listener: (event: unknown) => void) => {
      listeners.splice(listeners.indexOf(listener), 1);
    },
    requestSession: async () => {
      told.push("requestSession");
      await Promise.resolve();
      current = { name: "picked" };
    },
  };
  Reflect.set(globalThis, "cast", {
    framework: {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContext: { getInstance: () => castContext },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      CastContextEventType: { SESSION_STATE_CHANGED: "sessionstatechanged" },
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
      SessionState: {
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_STARTING: "SESSION_STARTING",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_ENDING: "SESSION_ENDING",
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own names
        SESSION_ENDED: "SESSION_ENDED",
      },
    },
  });
  return {
    session,
    told,
    say: (text) => {
      for (const listener of [...messageListeners]) {
        listener("urn:x-cast:test", text);
      }
    },
  };
}

describe("a Cast session the page left", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is left again before the next request where Chrome still holds it, without stopping its receiver", async () => {
    // The owner's Mac, 2026-12-09: Chrome kept the session its page had given up on, and the page
    // could cast again only once the owner stopped it in Chrome's own menu.
    vi.useFakeTimers();
    const { session, told } = givenAHeldSession(2);
    channelOf(session, "urn:x-cast:test").finish(undefined);
    const opened = openCastSession("ABCD1234");
    // A second for the leave, which did not take.
    await vi.advanceTimersByTimeAsync(1000);
    await opened;
    expect(told).toEqual(["endSession(false)", "endSession(false)", "requestSession"]);
  });

  it("is waited on to end before the next request, and not left twice where its leave took", async () => {
    vi.useFakeTimers();
    const { session, told } = givenAHeldSession(1);
    channelOf(session, "urn:x-cast:test").finish(undefined);
    const opened = openCastSession("ABCD1234");
    await vi.advanceTimersByTimeAsync(1000);
    await opened;
    expect(told).toEqual(["endSession(false)", "requestSession"]);
  });
});

describe("a Cast session finished with", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is left at once after its done, waiting on no answer of its receiver's (D686 §2)", () => {
    vi.useFakeTimers();
    beginCastAttempt();
    const { session, told } = givenAHeldSession(1);
    channelOf(session, "urn:x-cast:test").finish(12);
    expect(told).toEqual(["endSession(false)"]);
    expect(castAttemptEventsText()).toMatch(/done s\d+; .*leave s\d+/u);
  });

  it("is stopped, its cast stopped with its receiver still its own, and waited on before the next request (D686 §2)", async () => {
    vi.useFakeTimers();
    beginCastAttempt();
    const { session, told } = givenAHeldSession(1);
    channelOf(session, "urn:x-cast:test").stopWithItsCast();
    expect(told).toEqual(["endSession(true)"]);
    const opened = openCastSession("ABCD1234");
    await vi.advanceTimersByTimeAsync(1000);
    await opened;
    expect(told).toEqual(["endSession(true)", "requestSession"]);
    expect(castAttemptEventsText()).toMatch(/stop s\d+/u);
    expect(castAttemptEventsText()).not.toMatch(/done s\d+|leave s\d+/u);
  });

  it("is left telling its receiver nothing, its cast gone on from another device (D871 §6)", () => {
    vi.useFakeTimers();
    beginCastAttempt();
    const { session, told } = givenAHeldSession(1);
    channelOf(session, "urn:x-cast:test").letGo();
    expect(told).toEqual(["endSession(false)"]);
    expect(castAttemptEventsText()).toMatch(/leave s\d+/u);
    expect(castAttemptEventsText()).not.toMatch(/done s\d+/u);
  });

  it("notes for the core's log whether it was stopped on the core's word, or how its done went and that it left", async () => {
    vi.useFakeTimers();
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    channelOf(givenAHeldSession(1).session, "urn:x-cast:test").finish(12);
    channelOf(givenAHeldSession(1).session, "urn:x-cast:test").stopWithItsCast();
    await vi.advanceTimersByTimeAsync(5000);
    const notes = noted.mock.calls.map((call) => String(call[1])).join("\n");
    expect(notes).toMatch(/Cast: finished with session s\d+: its done went: the session left/u);
    expect(notes).toMatch(
      /Cast: finished with session s\d+: the core said its receiver was still this cast's: the session stopped/u,
    );
  });
});

describe("the Cast context", () => {
  it("sets the Cast context's options once a receiver app, however often the context is asked for", () => {
    givenAHeldSession(1);
    const sdk = Reflect.get(globalThis, "cast") as {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the Cast SDK's own name
      framework: { CastContext: { getInstance: () => object } };
    };
    const context = sdk.framework.CastContext.getInstance();
    const appsSet: unknown[] = [];
    Reflect.set(context, "setOptions", (options: { receiverApplicationId: unknown }) => {
      appsSet.push(options.receiverApplicationId);
    });
    onCastSessionJoined("ABCD1234", () => undefined)();
    onCastSessionJoined("ABCD1234", () => undefined)();
    onCastSessionJoined("WXYZ9876", () => undefined)();
    expect(appsSet).toEqual(["ABCD1234", "WXYZ9876"]);
  });
});
