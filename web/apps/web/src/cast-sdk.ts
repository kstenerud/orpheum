// SPDX-License-Identifier: MPL-2.0

/**
 * Google's Cast sender SDK, reached through a narrow adapter, since the SDK comes with no types this
 * tree may add (AGENTS.md rule 3): loaded from Google once a page means to cast, which the core's
 * policy allows on the client's screens (internal/core/webclient), and a session opened with a
 * receiver application, spoken to on one namespace. The Cast menu's Chromecast (google-cast.ts) uses
 * it. Chromium only; HTTPS or localhost only.
 */

import { noteForTheLog } from "@orpheum/sdk";

import { castSessionMark, noteCastEvent } from "./cast-attempt-events.ts";

/** Where the sender SDK loads from, its framework with it. */
export const castSenderScript =
  "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

/** How long the SDK may take to say whether casting is available, in milliseconds. */
const loadsWithinMs = 15_000;

/** The value at path under holder, or undefined where any step is missing. */
export function at(holder: unknown, ...path: readonly string[]): unknown {
  let value = holder;
  for (const name of path) {
    if ((typeof value !== "object" && typeof value !== "function") || value === null) {
      return undefined;
    }
    value = Reflect.get(value, name);
  }
  return value;
}

/** Calls holder's method name with args; throws where it has none. */
function call(holder: unknown, name: string, ...methodArguments: readonly unknown[]): unknown {
  const method = at(holder, name);
  if (typeof method !== "function") {
    throw new TypeError(`the Cast SDK has no ${name}`);
  }
  return Reflect.apply(method, holder, methodArguments);
}

/**
 * A failure the SDK gave as a bare error code, kept as code: "cancel" is the person's own choice.
 * isPicked is whether a device had been picked as it failed: where none was, the person closed the
 * picker, whatever the code (Chrome answers "session_error" to a picker closed having found no
 * device, the owner's 2026-11-18 console; docs/contributors/idiosyncrasies.md).
 */
class CastSdkFailure extends Error {
  readonly code: string;
  readonly isPicked: boolean;

  constructor(code: string, isPicked = true) {
    super(`the Cast SDK answered ${code}`);
    this.code = code;
    this.isPicked = isPicked;
  }
}

/** The code the SDK answers a request with whose picker the person closed choosing no device. */
const cancelledCode = "cancel";

/**
 * The code the SDK answers a message with on a namespace the receiver does not listen on: a receiver
 * page older than the sender, left running on the device across a deploy and joined, not launched.
 */
const notListenedCode = "invalid_parameter";

/** Whether cause is the receiver refusing a message on a namespace it does not listen on. */
export function isNotListenedOn(cause: unknown): boolean {
  return cause instanceof CastSdkFailure && cause.code === notListenedCode;
}

/** Whether cause is the person closing Chrome's Cast picker without choosing a device. */
export function isCancelledByThePerson(cause: unknown): boolean {
  return cause instanceof CastSdkFailure && (cause.code === cancelledCode || !cause.isPicked);
}

/**
 * What the SDK answered, awaited; a failure it gives as a bare error code ("cancel",
 * "receiver_unavailable", "session_error"), which a report would show only as "failed", as a
 * CastSdkFailure naming the code.
 */
async function answerOf(answer: unknown): Promise<unknown> {
  try {
    return await answer;
  } catch (cause) {
    throw typeof cause === "string" ? new CastSdkFailure(cause) : cause;
  }
}

/** The page's one load of the SDK, once begun. */
let loading: Promise<boolean> | undefined;

/**
 * Loads the sender SDK, once a page however often asked; answers whether casting is available here,
 * or fails where the script cannot load (the page's policy, the network) or says nothing in time,
 * after which it may be asked again.
 */
export async function loadCastSender(): Promise<boolean> {
  if (at(globalThis, "cast", "framework") !== undefined) {
    return true;
  }
  loading ??= scriptLoaded().catch((cause: unknown) => {
    loading = undefined;
    throw cause;
  });
  return await loading;
}

/** The name of the page's Trusted Types policy for the Cast sender's script. */
const castSenderPolicyName = "castSender";

/** The page's Trusted Types policy for the Cast sender's script, once made. */
let castSenderPolicy: unknown;

/**
 * The Cast sender's script address as the page's script may be given it: through a Trusted Types
 * policy that names castSenderScript and refuses any other address, so the content policy the
 * client's pages report on (`require-trusted-types-for 'script'`, internal/core/webclient) notes
 * nothing at each load; the address itself where the browser has no Trusted Types (Firefox,
 * Safari).
 */
export function castSenderScriptAddress(): unknown {
  const trustedTypes = at(globalThis, "trustedTypes");
  if (typeof at(trustedTypes, "createPolicy") !== "function") {
    return castSenderScript;
  }
  castSenderPolicy ??= call(trustedTypes, "createPolicy", castSenderPolicyName, {
    createScriptURL: (address: string) => {
      if (address !== castSenderScript) {
        throw new TypeError(`${castSenderPolicyName} loads only the Cast sender's script`);
      }
      return address;
    },
  });
  return call(castSenderPolicy, "createScriptURL", castSenderScript);
}

/** Adds the SDK's script to the page; answers what the SDK says of casting here. */
async function scriptLoaded(): Promise<boolean> {
  return await new Promise<boolean>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("the Cast SDK said nothing in time"));
    }, loadsWithinMs);
    Reflect.set(globalThis, "__onGCastApiAvailable", (isAvailable: unknown) => {
      clearTimeout(timer);
      resolve(isAvailable === true);
    });
    const script = document.createElement("script");
    Reflect.set(script, "src", castSenderScriptAddress());
    script.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("the Cast SDK's script did not load"));
    });
    document.head.append(script);
  });
}

/** The page's Cast context. */
function castContext(): unknown {
  return call(at(globalThis, "cast", "framework", "CastContext"), "getInstance");
}

/** The SDK's event type of its context's session state changing. */
function stateChangedType(): unknown {
  return at(globalThis, "cast", "framework", "CastContextEventType", "SESSION_STATE_CHANGED");
}

/**
 * A message's type as the cast's events name it, the message an object or its JSON text: its type
 * alone, never what else it holds (a grant); "?" where it names none.
 */
function typeNamed(message: unknown): unknown {
  return (
    (typeof message === "string"
      ? /"type":"(\w{1,20})"/u.exec(message)?.[1]
      : at(message, "type")) ?? "?"
  );
}

/** The contexts whose every change of session state the cast's events note. */
const contextsNoted = new WeakSet<object>();

/**
 * Has the cast's events note each change of session state context says, once a context: the state,
 * and the session it concerns (the event's own, else the context's current one) (VQ482). The noting
 * never fails a cast: it is for the log alone.
 */
function noteStatesOf(context: unknown): void {
  if (typeof context !== "object" || context === null || contextsNoted.has(context)) {
    return;
  }
  contextsNoted.add(context);
  const noted = (event: unknown): void => {
    try {
      const session = at(event, "session") ?? call(context, "getCurrentSession");
      noteCastEvent(`${String(at(event, "sessionState"))} ${castSessionMark(session)}`);
    } catch {
      // Not noted: the events are for the log alone.
    }
  };
  call(context, "addEventListener", stateChangedType(), noted);
}

/**
 * The page's Cast context, set to the receiver app appId: a session of it that a page of this origin
 * left running is joined by the SDK itself (ORIGIN_SCOPED), which says it SESSION_RESUMED.
 */
function castContextFor(appId: string): unknown {
  const context = castContext();
  const isSet = typeof context === "object" && context !== null && appIdsSet.get(context) === appId;
  if (!isSet) {
    call(context, "setOptions", {
      receiverApplicationId: appId,
      autoJoinPolicy: at(globalThis, "chrome", "cast", "AutoJoinPolicy", "ORIGIN_SCOPED"),
    });
    if (typeof context === "object" && context !== null) {
      appIdsSet.set(context, appId);
    }
  }
  noteStatesOf(context);
  return context;
}

/**
 * The receiver app each Cast context was last set to. Its options are set once an app, never again:
 * at each setting the SDK starts over and joins the page's own running session anew, as a second
 * session object (SESSION_RESUMED), and from then no message of the page's reaches the receiver on
 * either (a Pixel's Chrome, 2026-12-12: each send failed with "timeout" while the cast ran).
 */
const appIdsSet = new WeakMap<object, string>();

/** How many of openCastSession's pickers are open now: a session starting meanwhile is theirs. */
let picking = 0;

/**
 * Tells listener each session of the receiver app appId the page has without Chrome's picker: the
 * context's current one now, if it has one, and each one the SDK says resumed (a page of this origin
 * loaded again and auto-joined to the session it left running, or Chrome handing the page its
 * session back as a new object as it comes back from the background) or started while no picker of
 * openCastSession's is open. Opens no picker; returns the unsubscribing.
 */
export function onCastSessionJoined(
  appId: string,
  listener: (session: unknown) => void,
): () => void {
  const context = castContextFor(appId);
  const changed = stateChangedType();
  const resumed = at(globalThis, "cast", "framework", "SessionState", "SESSION_RESUMED");
  const started = at(globalThis, "cast", "framework", "SessionState", "SESSION_STARTED");
  const tellCurrent = (): void => {
    const session = call(context, "getCurrentSession");
    if (session !== null && session !== undefined) {
      listener(session);
    }
  };
  const heard = (event: unknown): void => {
    const said = at(event, "sessionState");
    if (said !== undefined && (said === resumed || (said === started && picking === 0))) {
      tellCurrent();
    }
  };
  call(context, "addEventListener", changed, heard);
  tellCurrent();
  return () => {
    call(context, "removeEventListener", changed, heard);
  };
}

/**
 * Opens a session with the receiver app appId, Chrome's own picker asking the person to pick a device
 * (the press that asks must be the person's); answers the SDK's session, or fails where they pick
 * none or it cannot launch.
 */
export async function openCastSession(appId: string): Promise<unknown> {
  const context = castContextFor(appId);
  await leaveHeldSession(context);
  // A session starts only once a device is picked: none heard starting, the picker was closed.
  const changed = stateChangedType();
  const starting = at(globalThis, "cast", "framework", "SessionState", "SESSION_STARTING");
  let isPicked = false;
  const heard = (event: unknown): void => {
    isPicked ||= at(event, "sessionState") === starting;
  };
  call(context, "addEventListener", changed, heard);
  let failure: unknown;
  picking += 1;
  noteCastEvent("request");
  try {
    failure = await answerOf(call(context, "requestSession"));
  } catch (cause) {
    // The SDK rejects with its code, or answers it: either way, a failure says whether one was picked.
    throw cause instanceof CastSdkFailure ? new CastSdkFailure(cause.code, isPicked) : cause;
  } finally {
    picking -= 1;
    call(context, "removeEventListener", changed, heard);
  }
  if (typeof failure === "string") {
    throw new CastSdkFailure(failure, isPicked);
  }
  const session = call(context, "getCurrentSession");
  noteCastEvent(`current ${castSessionMark(session)}`);
  if (session === null || session === undefined) {
    throw new Error("no session");
  }
  return session;
}

/**
 * The id of the receiver application session runs, as the SDK says it (its application metadata);
 * undefined where it says none.
 */
export function receiverAppIdOf(session: unknown): unknown {
  return typeof at(session, "getApplicationMetadata") === "function"
    ? at(call(session, "getApplicationMetadata"), "applicationId")
    : undefined;
}

/** A session with a receiver, spoken to on one namespace. */
export interface CastChannel {
  /** The Cast device's own name, as its owner named it. */
  readonly receiverName: string;
  readonly send: (message: Readonly<Record<string, unknown>>) => Promise<void>;
  /** Tells listener each message the receiver sends, parsed where it is JSON. */
  readonly onMessage: (listener: (message: unknown) => void) => void;
  /**
   * Tells listener once the session is over, however it ended, and whether the person ended it in
   * Chrome's own Cast control (isStoppedThere) rather than losing its device (D552 §5).
   */
  readonly onEnded: (listener: (isStoppedThere: boolean) => void) => void;
  /**
   * This sender is finished with the session (D661): tells the receiver it is done with the device
   * deviceId, the one the receiver answered ready as (`{ type: "done", deviceId }`; `{ type: "done" }`
   * where it answered none), and leaves the session without stopping the receiver application, which
   * may serve another sender now: the receiver decides whether it stops. The telling is best effort,
   * the session left whether or not it is heard. Where the receiver, stopping, answers `stopMe` for
   * that device (any, where it named none) within a second, the page stops the session instead, as
   * only a stop the page asks for removes the entry Chrome keeps for it (D685 §2).
   */
  readonly finish: (deviceId: number | undefined) => void;
  /**
   * Ends the session stopping the receiver application for every sender: only for a receiver page
   * older than this one, which does not listen on the namespace, so it is launched again as it is now.
   */
  readonly stopOlderReceiver: () => void;
  /** Whether session, the SDK's, is the one this channel speaks on. */
  readonly isOf: (session: unknown) => boolean;
}

/** session, the SDK's, spoken to on namespace. */
export function channelOf(session: unknown, namespace: string): CastChannel {
  const name = at(call(session, "getCastDevice"), "friendlyName");
  const mark = castSessionMark(session);
  return {
    receiverName: typeof name === "string" ? name : "",
    send: async (message) => {
      await answerOf(call(session, "sendMessage", namespace, message));
      noteCastEvent(`sent ${String(typeNamed(message))} ${mark}`);
    },
    onMessage: (listener) => {
      call(session, "addMessageListener", namespace, (_namespace: unknown, text: unknown) => {
        noteCastEvent(`heard ${String(typeNamed(text))} ${mark}`);
        try {
          listener(typeof text === "string" ? JSON.parse(text) : text);
        } catch {
          listener(text);
        }
      });
      noteCastEvent(`listen ${mark}`);
    },
    onEnded: (listener) => {
      onSessionEnded(session, listener);
    },
    finish: (deviceId) => {
      const done = deviceId === undefined ? { type: "done" } : { type: "done", deviceId };
      // Noted at once, as a failure's report carries the events so far; its stop or leave follows.
      noteCastEvent(`done ${mark}`);
      // Listened for before the done is sent, so an answer however quick is heard (D685 §2).
      const answered = receiverAnswerToDone(session, namespace, deviceId);
      let sent: Promise<string>;
      try {
        sent = answerOf(call(session, "sendMessage", namespace, done)).then(
          () => "went",
          (cause: unknown) => `failed (${String(cause).slice(0, 40)})`,
        );
      } catch {
        // Not sent: the session is left all the same, the receiver's idle close its end (idle.ts).
        sent = Promise.resolve("could not be sent");
      }
      noteFinishForTheLog(mark, sent, answered);
      // Stopped where the receiver asks it, left otherwise (D685 §2); the end is kept for the next
      // request to wait on (leaveHeldSession), not waited on here.
      keepEnding(
        session,
        answered.then(async (answer) => {
          if (answer !== "ended") {
            await endSessionHeard(session, answer === "stopMe");
          }
        }),
      );
    },
    stopOlderReceiver: () => {
      call(session, "endSession", true);
    },
    isOf: (other) => other === session,
  };
}

/**
 * Tells listener once session is over: the context's state changed to ended while session was its
 * current one, or no longer is; and whether the person stopped it in Chrome's own Cast control.
 * The SDK's ended event carries no error code (its errorCode is a start failure's alone), but the
 * person's Stop there reaches the SDK as the receiver action STOP, which it says as SESSION_ENDING
 * before SESSION_ENDED; a device switched off or lost ends the session with SESSION_ENDED alone
 * (D552 §5).
 */
function onSessionEnded(session: unknown, listener: (isStoppedThere: boolean) => void): () => void {
  const context = castContext();
  const changed = stateChangedType();
  const ending = at(globalThis, "cast", "framework", "SessionState", "SESSION_ENDING");
  const ended = at(globalThis, "cast", "framework", "SessionState", "SESSION_ENDED");
  let isTold = false;
  let isEnding = false;
  const heard = (event: unknown): void => {
    const said = at(event, "sessionState");
    if (isTold || (said !== ended && said !== ending)) {
      return;
    }
    const current = call(context, "getCurrentSession");
    if (current !== null && current !== undefined && current !== session) {
      return; // another session's end
    }
    if (said === ending) {
      isEnding = true;
      return;
    }
    isTold = true;
    call(context, "removeEventListener", changed, heard);
    listener(isEnding);
  };
  call(context, "addEventListener", changed, heard);
  return () => {
    call(context, "removeEventListener", changed, heard);
  };
}

/**
 * How long the page listens, once it sent its done, for the receiver to ask it to stop the session
 * (`stopMe`, D685 §2), in milliseconds; the receiver stops itself a second after that (its
 * `stopsItselfAfterMs`).
 */
const stopMeHeardWithinMs = 1000;

/**
 * How long a leave or stop of a session may take to be heard, in milliseconds: the next request waits
 * on it no longer, its waits (stopMeHeardWithinMs, then a leave and a second leave) well within the
 * five seconds Chrome keeps the person's press as theirs, which its picker needs.
 */
const leaveHeardWithinMs = 1000;

/**
 * How long a done's send may take to say how it went before the finish's note says it did not, in
 * milliseconds: Chrome's own limit on a message is shorter.
 */
const doneSendNotedWithinMs = 5000;

/**
 * Notes for the core's log how the page's finish with session mark went: whether its done went, what
 * the receiver answered, and so whether the session was stopped or left. A stop that left Chrome
 * holding the session (VQ482) could not be told from the core's log: nothing there said whether the
 * receiver's stopMe reached the page.
 */
function noteFinishForTheLog(
  mark: string,
  sent: Promise<string>,
  answered: Promise<AnswerToDone>,
): void {
  const sentInTime = Promise.race([
    sent,
    new Promise<string>((resolve) => {
      setTimeout(() => {
        resolve("did not say how it went");
      }, doneSendNotedWithinMs);
    }),
  ]);
  const outcomes: Record<AnswerToDone, string> = {
    stopMe: "the receiver asked to be stopped: the session stopped",
    none: "the receiver asked nothing in time: the session left",
    ended: "the session ended first",
  };
  void Promise.all([sentInTime, answered]).then(([send, answer]) => {
    noteForTheLog(`Cast: finished with session ${mark}: its done ${send}; ${outcomes[answer]}`);
  });
}

/** What the receiver answered a page's done with (D685 §2): stopMe, nothing, or the session ended. */
type AnswerToDone = "stopMe" | "none" | "ended";

/**
 * What session's receiver, told on namespace that the page is done with deviceId, answers within
 * stopMeHeardWithinMs: `stopMe` naming deviceId (any `stopMe`, where the page named none); the
 * session's end, as a receiver from before D685 stops at once (§3); or nothing.
 */
function receiverAnswerToDone(
  session: unknown,
  namespace: string,
  deviceId: number | undefined,
): Promise<AnswerToDone> {
  return new Promise((resolve) => {
    let isAnswered = false;
    let stopHearingEnd = (): void => undefined;
    let stopHearingMessages = (): void => undefined;
    const answer = (said: AnswerToDone): void => {
      if (isAnswered) {
        return;
      }
      isAnswered = true;
      clearTimeout(timer);
      try {
        stopHearingEnd();
        stopHearingMessages();
      } catch {
        // The session or its SDK is gone: nothing is left to hear from.
      }
      resolve(said);
    };
    const timer = setTimeout(() => {
      answer("none");
    }, stopMeHeardWithinMs);
    try {
      const heard = (_namespace: unknown, text: unknown): void => {
        if (isStopMeFor(text, deviceId)) {
          answer("stopMe");
        }
      };
      call(session, "addMessageListener", namespace, heard);
      stopHearingMessages = () => {
        call(session, "removeMessageListener", namespace, heard);
      };
      stopHearingEnd = onSessionEnded(session, () => {
        answer("ended");
      });
    } catch {
      // No session or context to hear from: the SDK's session is gone, and nothing asks a stop.
      answer("none");
    }
  });
}

/** Whether text, a receiver's message, is its `stopMe` for deviceId, or any where deviceId is none. */
function isStopMeFor(text: unknown, deviceId: number | undefined): boolean {
  let message: unknown = text;
  if (typeof text === "string") {
    try {
      message = JSON.parse(text);
    } catch {
      return false;
    }
  }
  return (
    at(message, "type") === "stopMe" &&
    (deviceId === undefined || at(message, "deviceId") === deviceId)
  );
}

/**
 * Each session the page finished with (finish), with its end: answered once the SDK says it ended,
 * or once its waits passed where it says nothing.
 */
const endings = new WeakMap<object, Promise<void>>();

/** Keeps ending, session's end, for the next request to wait on (leaveHeldSession); it never fails. */
function keepEnding(session: unknown, ending: Promise<void>): void {
  if (typeof session === "object" && session !== null) {
    endings.set(
      session,
      ending.catch(() => undefined),
    );
  }
}

/**
 * Ends session, the page's hold on it alone (a leave, D661) or, isStopping, its receiver application
 * too, as the receiver asked (D685 §2): answered once the SDK says it ended, or at leaveHeardWithinMs.
 * A leave leaves the session the page's no longer, though Chrome may go on holding it
 * (docs/contributors/idiosyncrasies.md).
 */
function endSessionHeard(session: unknown, isStopping: boolean): Promise<void> {
  // Its end, or none, is in the next attempt's events, as Chrome's state and what it held.
  noteCastEvent(`${isStopping ? "stop" : "leave"} ${castSessionMark(session)}`);
  const ended = new Promise<void>((resolve) => {
    let stopHearing = (): void => undefined;
    const timer = setTimeout(() => {
      try {
        stopHearing();
      } finally {
        resolve();
      }
    }, leaveHeardWithinMs);
    try {
      stopHearing = onSessionEnded(session, () => {
        clearTimeout(timer);
        resolve();
      });
    } catch {
      // No context to hear the end from: the SDK is gone, and the session with it.
      clearTimeout(timer);
      resolve();
    }
  });
  call(session, "endSession", isStopping);
  return ended;
}

/**
 * Before the page asks for a session, a session it left that Chrome still holds as current is waited
 * on to end, and left again where its leave did not take: the owner's Mac, 2026-12-09, kept a session
 * its page had given up on, and could cast again only once the owner stopped it in Chrome's own menu.
 */
async function leaveHeldSession(context: unknown): Promise<void> {
  const held = (): unknown => call(context, "getCurrentSession");
  const session = held();
  const ending = typeof session === "object" && session !== null ? endings.get(session) : undefined;
  // The cast's events say what Chrome held, and whether a session the page left it held still.
  noteCastEvent(`held ${castSessionMark(session)}`);
  if (ending === undefined) {
    return;
  }
  await ending;
  if (held() === session) {
    await endSessionHeard(session, false);
  }
}
