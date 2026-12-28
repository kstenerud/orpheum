// SPDX-License-Identifier: MPL-2.0

/**
 * Google's Cast sender SDK, reached through a narrow adapter, since the SDK comes with no types this
 * tree may add (AGENTS.md rule 3): loaded from Google once a page means to cast, which the core's
 * policy allows on the client's screens (internal/core/webclient), and a session opened with a
 * receiver application, spoken to on one namespace. The Cast menu's Chromecast (google-cast.ts) uses
 * it. Chromium only; HTTPS or localhost only.
 */

import { noteForTheLog } from "@orpheum/sdk/problem";
import { trustedScriptAddress } from "@orpheum/sdk-web";

import { castAttemptEventsText, castSessionMark, noteCastEvent } from "./cast-attempt-events.ts";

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
  /** The device picked, as the SDK named it starting its session; "" where it named none. */
  readonly pickedName: string;

  constructor(code: string, isPicked = true, pickedName = "") {
    super(`the Cast SDK answered ${code}`);
    this.code = code;
    this.isPicked = isPicked;
    this.pickedName = pickedName;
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
 * The device picked in Chrome's Cast picker whose session could not start, where cause is that
 * failure: its name, "" where the SDK named none; undefined for any other cause, the person's own
 * closing of the picker among them (D875 §14, amending D824).
 */
export function unreachedDeviceOf(cause: unknown): string | undefined {
  return cause instanceof CastSdkFailure && !isCancelledByThePerson(cause)
    ? cause.pickedName
    : undefined;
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

/**
 * The Cast sender's script address as the page's script may be given it: through the Trusted Types
 * policy "castSender", which gives castSenderScript and refuses any other address
 * (trustedScriptAddress), so the page's content policy notes nothing at each load.
 */
export function castSenderScriptAddress(): unknown {
  return trustedScriptAddress("castSender", castSenderScript);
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
 * either (a Pixel's Chrome, 2026-12-12: each send failed with "timeout" while the cast ran). Its entry
 * goes once a request fails with no session held, so the next request sets them afresh (requestFailed).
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
  let pickedName = "";
  const heard = (event: unknown): void => {
    if (at(event, "sessionState") === starting) {
      isPicked = true;
      const named = deviceNameOf(at(event, "session"));
      pickedName = named === "" ? pickedName : named;
    }
  };
  call(context, "addEventListener", changed, heard);
  let failure: unknown;
  picking += 1;
  noteCastEvent("request");
  try {
    // The SDK rejects with its code, or answers it: either way, a failure.
    const answer = await answerOf(call(context, "requestSession"));
    failure = typeof answer === "string" ? new CastSdkFailure(answer) : undefined;
  } catch (cause) {
    failure = cause;
  } finally {
    picking -= 1;
    call(context, "removeEventListener", changed, heard);
  }
  if (failure !== undefined) {
    throw requestFailed(context, failure, { isPicked, pickedName });
  }
  const session = call(context, "getCurrentSession");
  noteCastEvent(`current ${castSessionMark(session)}`);
  if (session === null || session === undefined) {
    throw requestFailed(context, new Error("no session"), { isPicked, pickedName });
  }
  return session;
}

/**
 * What a request of context's failing with cause is thrown as: a failure the SDK gave as a code says
 * whether a device was picked (isPicked). Where the page holds no session after it, the context's
 * options are set afresh at the next request (castContextFor), as a reload of the page sets them: a
 * desktop Chrome whose cast the page had left, and Chrome then stopped, did nothing at each press of
 * Cast after until a reload (D824, VQ550). A failure taken as the person's closing of the picker though
 * Chrome's code is not its cancel is noted for the core's log with the attempt's Cast events, as a
 * failure said to the person is (D824).
 */
function requestFailed(
  context: unknown,
  cause: unknown,
  picked: { readonly isPicked: boolean; readonly pickedName: string },
): unknown {
  const { isPicked } = picked;
  const failure =
    cause instanceof CastSdkFailure
      ? new CastSdkFailure(cause.code, isPicked, picked.pickedName)
      : cause;
  const held: unknown = call(context, "getCurrentSession");
  if (typeof context === "object" && context !== null && (held === null || held === undefined)) {
    appIdsSet.delete(context);
  }
  if (failure instanceof CastSdkFailure && failure.code !== cancelledCode && !failure.isPicked) {
    noteForTheLog(
      `Cast: a request answered ${failure.code} with no device picked, taken as the picker closed: ${castAttemptEventsText()}`,
    );
  }
  return failure;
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
   * the session left whether or not it is heard. The leave is kept for the next request to wait on
   * (leaveHeldSession).
   */
  readonly finish: (deviceId: number | undefined) => void;
  /**
   * This sender is finished with the session of a cast the core said was stopped with its receiver
   * still its own (D686 §2): ends it stopping the receiver application, as only a stop the page asks
   * for removes the entry Chrome on a computer keeps for its session (docs/contributors/
   * idiosyncrasies.md). The stop is kept for the next request to wait on, as a leave is.
   */
  readonly stopWithItsCast: () => void;
  /**
   * This sender lets go of the session of a cast that went on from another device of the person's, a
   * move having taken it along (D871 §6): leaves it, telling the receiver nothing, so it plays on
   * with no sender. The leave is kept for the next request to wait on, as a finish's is.
   */
  readonly letGo: () => void;
  /**
   * Ends the session stopping the receiver application for every sender: only for a receiver page
   * older than this one, which does not listen on the namespace, so it is launched again as it is now.
   */
  readonly stopOlderReceiver: () => void;
  /** Whether session, the SDK's, is the one this channel speaks on. */
  readonly isOf: (session: unknown) => boolean;
}

/** What the core's log is told of a session stopped on the core's word (D686 §2). */
const stoppedWord = "the core said its receiver was still this cast's: the session stopped";

/** What the core's log is told of a session let go of, its cast gone on from another device (D871 §6). */
const movedOnWord =
  "its cast went on from another device: the session left, the receiver told nothing";

/**
 * Ends session on the core's word, said, which the core's log is told: isStopping, its receiver
 * application stopped too, its cast stopped with its receiver still its own (D686 §2); otherwise
 * left, the receiver told nothing, its cast gone on from another device (D871 §6). Kept for the next
 * request to wait on, as a finish's leave is.
 */
function endOnTheCoresWord(session: unknown, said: string, isStopping: boolean): void {
  noteFinishForTheLog(castSessionMark(session), Promise.resolve(said));
  keepEnding(session, endSessionHeard(session, isStopping));
}

/** The name of session's Cast device, as its owner named it; "" where the SDK says none. */
function deviceNameOf(session: unknown): string {
  const name =
    typeof at(session, "getCastDevice") === "function"
      ? at(call(session, "getCastDevice"), "friendlyName")
      : undefined;
  return typeof name === "string" ? name : "";
}

/** session, the SDK's, spoken to on namespace. */
export function channelOf(session: unknown, namespace: string): CastChannel {
  const mark = castSessionMark(session);
  return {
    receiverName: deviceNameOf(session),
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
      // Noted at once, as a failure's report carries the events so far; its leave follows.
      noteCastEvent(`done ${mark}`);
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
      noteFinishForTheLog(
        mark,
        doneSentInTime(sent).then((send) => `its done ${send}: the session left`),
      );
      // Left at once, the done sent first: the SDK sends in order, and leaving waits on no answer.
      // The leave is kept for the next request to wait on (leaveHeldSession), not waited on here.
      keepEnding(session, endSessionHeard(session, false));
    },
    stopWithItsCast: () => {
      endOnTheCoresWord(session, stoppedWord, true);
    },
    letGo: () => {
      endOnTheCoresWord(session, movedOnWord, false);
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
 * How long a leave or stop of a session may take to be heard, in milliseconds: the next request waits
 * on it no longer, its waits (a leave or stop, and a second leave) well within the five seconds
 * Chrome keeps the person's press as theirs, which its picker needs.
 */
const leaveHeardWithinMs = 1000;

/**
 * How long a done's send may take to say how it went before the finish's note says it did not, in
 * milliseconds: Chrome's own limit on a message is shorter.
 */
const doneSendNotedWithinMs = 5000;

/**
 * Notes for the core's log how the page's finish with session mark went, once outcome says it: whether
 * it stopped the session on the core's word (D686 §2), or whether its done went and it left. A stop
 * that left Chrome holding the session (VQ482) could not be told from the core's log otherwise.
 */
function noteFinishForTheLog(mark: string, outcome: Promise<string>): void {
  void outcome.then((said) => {
    noteForTheLog(`Cast: finished with session ${mark}: ${said}`);
  });
}

/** How a done's send went, sent, or that it did not say within doneSendNotedWithinMs. */
function doneSentInTime(sent: Promise<string>): Promise<string> {
  return Promise.race([
    sent,
    new Promise<string>((resolve) => {
      setTimeout(() => {
        resolve("did not say how it went");
      }, doneSendNotedWithinMs);
    }),
  ]);
}

/**
 * Each session the page finished with (finish, stopWithItsCast), with its end: answered once the SDK
 * says it ended, or once its wait passed where it says nothing.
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
 * too, as the core's word has it (D686 §2): answered once the SDK says it ended, or at
 * leaveHeardWithinMs.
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
