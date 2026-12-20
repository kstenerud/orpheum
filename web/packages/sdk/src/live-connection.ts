// SPDX-License-Identifier: MPL-2.0

/**
 * A signed-in page's live connection (D337 §2; plans/cast-to-device.md §3): a second socket to the
 * session socket's address, opened with a hello of its own, so it travels wherever that one does.
 * The core keeps which of a person's devices are connected now by it, tells each of their pages when
 * that changes, and hands a device a cast to receive on it.
 */

import {
  array,
  boolean,
  literal,
  nonEmpty,
  number,
  object,
  optional,
  pipe,
  string,
  type GenericSchema,
} from "valibot";

import { noteForTheLog } from "./problem.ts";
import {
  readSocketMessage,
  refusalReporter,
  type MessageSchemas,
  type SocketRead,
} from "./socket-message.ts";
import { ShownCheck } from "./shown-check.ts";
import { whenPageChanges, type PageOfConnection } from "./shown-page.ts";
import { deadAfterUnansweredPings, nextReconnect, pingEveryMs } from "./together-connection.ts";
import {
  coreProtocolVersion,
  socketErrorSchema,
  unknownKeyCode,
  type OpenTogetherSocket,
  type SocketError,
  type TogetherSocket,
} from "./together.ts";
import { heardUnknownKey } from "./together-unknown-key.ts";

/**
 * A cast handed to this device to receive: its session of one, what it plays, and who cast it; handed
 * again each time what it plays changes, the same cast while the session lasts (D364).
 */
export interface CastToReceive {
  readonly castId: number;
  /** The cast session's credential, which the receiver's session socket says hello with (D88). */
  readonly membershipCredential: string;
  /** What it plays; 0 for nothing, the receiver ready for the next video (D364 §5). */
  readonly fileId: number;
  /** The film's name, which the receiver asks whether to play (D358 §1); empty for none. */
  readonly itemName: string;
  /**
   * The title fileId plays as, the one it was opened from: one file filed both as a film and as an
   * episode plays as the one opened (B0 question 20). Undefined for the title it is filed as first.
   */
  readonly itemId?: number | undefined;
  /** Where the sender stood, in ms; undefined to start where the person left the film. */
  readonly positionMs?: number | undefined;
  /** Whether it opens the film paused at positionMs, as the sender had it (the owner, 2026-11-08). */
  readonly isPaused?: boolean | undefined;
  readonly fromDeviceId: number;
  readonly fromDeviceName: string;
  /**
   * A credential for the Watch Together session the person is in, if any: one they host, which the
   * receiver plays as their player, leading it, so what they play plays for the group (D364 §11), or,
   * isTogetherFollower, one they joined as a guest, which the receiver follows as just another follower
   * (D371 §4).
   */
  readonly togetherCredential?: string | undefined;
  readonly isTogetherFollower?: boolean | undefined;
  /**
   * The core's session the cast is in now: its own, or the Watch Together session its person's part
   * is in (D555 §2, §7). The credential is a new one at each hand, so the cast moved to another
   * session is told by this; undefined from a core before it, whose receiver tells it by the credential.
   */
  readonly sessionId?: number | undefined;
}

/**
 * The cast this device sends, as every page of it is told (D364 §6, §7): to which device, what plays
 * there, and whether that device said Use to it.
 */
export interface CastSending {
  readonly castId: number;
  readonly receiverDeviceId: number;
  readonly receiverName: string;
  /** What plays on the receiver; 0 for nothing, ready for the next video (D364 §5). */
  readonly fileId: number;
  readonly itemName: string;
  /** How long it plays, in ms; 0 when unknown. */
  readonly durationMs: number;
  /** Whether the receiver said Use, asked once (D364 §2). */
  readonly isAccepted: boolean;
  /**
   * Whether the receiver is a guest receiver (D465 §1): a Chromecast's, in no devices message, which
   * its sender hears by the cast's session alone (D550 §2).
   */
  readonly isGuestReceiver: boolean;
}

/** What the live connection knows now. */
export interface LiveSnapshot {
  /**
   * Whether it is connected now: its hello welcomed (D675 §4), or told the devices, since it last
   * opened a socket. The core registers the device before the welcome leaves it (live_socket.go).
   */
  readonly isConnected: boolean;
  /** The person's devices connected now, this one among them, by id; empty until told. */
  readonly deviceIds: readonly number[];
  /** Those of deviceIds with an Orpheum tab in front, which a cast can go to (D338 §2). */
  readonly inFrontDeviceIds: readonly number[];
  /** The person's devices receiving a cast now, which no device may cast to until it ends (D386 §1). */
  readonly receivingDeviceIds: readonly number[];
  /** The last cast handed to this device, until it is taken (takeReceive). */
  readonly receive: CastToReceive | undefined;
  /** The cast this device sends, as last told; undefined for none, or until told. */
  readonly sending: CastSending | undefined;
  /**
   * The cast that the sending message which ended it said a person stopped with its receiver, a
   * Google Cast device's, still its own (D686 §1), until the next sending message; undefined for any
   * other. Told in the same change as sending's end, so the page reads both together.
   */
  readonly castStoppedWithItsReceiver: number | undefined;
  /** Whether the server has said, since the page loaded, what this device sends: none, or a cast. */
  readonly isSendingKnown: boolean;
  /**
   * Whether the server has said what this device sends since the connection last opened a socket,
   * which it says as each connection opens (D364 §6): sending is then its word on that socket, not
   * one kept from a socket lost, whose cast may have ended meanwhile. The server may say the devices
   * first, so isConnected can be true a moment before this is.
   */
  readonly isSendingToldOnSocket: boolean;
  /**
   * Whether the server has said, since the page loaded, whether it hands this device a cast as it
   * connects: a cast handed, or the answer to the ping sent once it told the devices, which the server
   * answers only after anything it hands a connection on connecting, a receiver loaded again among
   * them (D383 §2). In front, a tab still receiving is handed its cast before this.
   */
  readonly isReceiveKnown: boolean;
  /**
   * Whether the server refused the sign-in, or said it ended (the device removed from another),
   * after which it connects no more.
   */
  readonly isRefused: boolean;
  /** The server's words for refusing the sign-in, where its close frame said any. */
  readonly refusalReason: string | undefined;
  /**
   * How many times the server has said, since the page loaded, that the person's Watch Together part
   * changed, on this device or another of theirs: each time, the page reads it again.
   */
  readonly togetherChanges: number;
  /**
   * How many times the server has said, since the page loaded, that the person's devices changed: one
   * renamed, signed out or removed, on any of their devices. Each time, the page reads them again
   * (D752 §6).
   */
  readonly devicesChanges: number;
  /** How many times, since the page loaded, the person hid their last thing played: read Home again (D766 §5). */
  readonly lastPlayedChanges: number;
}

/**
 * A guest receiver ready for its cast, as the core tells the device that sent its grant (D684 §1): the
 * device the core made of it, which the cast goes to, and its name as the Cast menu showed it, the
 * one its grant was asked under.
 */
export interface GuestReady {
  readonly receiverDeviceId: number;
  readonly receiverName: string;
}

/** A page's live connection. */
export interface LiveConnection {
  readonly snapshot: () => LiveSnapshot;
  /** Calls listener whenever the snapshot changes; returns the unsubscribing. */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Calls listener with each guest receiver the core says is ready from now on (D684 §1), a word heard
   * once and kept nowhere; returns the unsubscribing.
   */
  readonly hearGuestReady: (listener: (ready: GuestReady) => void) => () => void;
  /** Says the cast handed over has been taken, so it is not taken again. */
  readonly takeReceive: () => void;
  /** Tells the server the page's tab came to the front, or went behind (D338 §2). */
  readonly showFront: (isInFront: boolean) => void;
  readonly open: () => void;
  readonly close: () => void;
}

/**
 * What a live connection needs. Its page (PageOfConnection) is heard as the session connection hears
 * its own, by one mechanism: shown again, or the way to the core back, its socket is pinged and dropped
 * as dead unless it answers within shownAnswerWithinMs, and one waiting to connect again connects at
 * once; left, its socket closes, until the page returns from the back/forward cache. Its own pings
 * waited out their silence limit after a phone was unlocked (the S23: 20 s, VQ126's run, 2026-10-29).
 */
export interface LiveConnectionOptions extends PageOfConnection {
  /** The page's session token, sent in the hello, never in the address (D154). */
  readonly sessionToken: string;
  /** The web client's script the page runs, said in the hello for the server's log. */
  readonly clientScript?: string | undefined;
  /** The client's codebase's name, said in the hello (D675 §6): "orpheum-web", "orpheum-cast". */
  readonly name?: string | undefined;
  /** The client's release, its build's git description, said in the hello (D675 §6). */
  readonly release?: string | undefined;
  readonly openSocket: OpenTogetherSocket;
  readonly monotonicMs: () => number;
  /** Whether the page's tab is in front now, said in each hello (D338 §2); in front when not given. */
  readonly isInFront?: (() => boolean) | undefined;
  /**
   * What this device sends as the page's start said it (D723 §6), where it said: the snapshot starts
   * with it known, as after the first sending message, until the socket says afresh. Not given, it
   * is unknown until then.
   */
  readonly sendingAtStart?: { readonly sending: CastSending | undefined } | undefined;
}

/** The WebSocket close code the server sends when it refuses the hello: a sign-in it does not know. */
const policyViolationCode = 1008;

const startingSnapshot: LiveSnapshot = {
  isConnected: false,
  deviceIds: [],
  inFrontDeviceIds: [],
  receivingDeviceIds: [],
  receive: undefined,
  sending: undefined,
  castStoppedWithItsReceiver: undefined,
  isSendingKnown: false,
  isSendingToldOnSocket: false,
  isReceiveKnown: false,
  isRefused: false,
  refusalReason: undefined,
  togetherChanges: 0,
  devicesChanges: 0,
  lastPlayedChanges: 0,
};

/**
 * A receive message's cast, as the core's live.Receive sends it: itemId, positionMs, isPaused,
 * togetherCredential, isTogetherFollower and sessionId are omitted where zero, empty or false
 * (omitempty), and read as absent; the rest it always sends.
 */
const receiveSchema: GenericSchema<unknown, CastToReceive> = object({
  castId: number(),
  membershipCredential: pipe(string(), nonEmpty()),
  fileId: number(),
  itemName: string(),
  itemId: optional(number()),
  positionMs: optional(number()),
  isPaused: optional(boolean()),
  fromDeviceId: number(),
  fromDeviceName: string(),
  togetherCredential: optional(string()),
  isTogetherFollower: optional(boolean()),
  sessionId: optional(number()),
});

/**
 * A sending message's cast, as the core's live.Sending sends it: every field but isGuestReceiver,
 * which is omitted where false (omitempty).
 */
export const sendingSchema: GenericSchema<unknown, CastSending> = object({
  castId: number(),
  receiverDeviceId: number(),
  receiverName: string(),
  fileId: number(),
  itemName: string(),
  durationMs: number(),
  isAccepted: boolean(),
  isGuestReceiver: optional(boolean(), false),
});

/** One message the server sends on a live connection, as its schema reads it (liveSchemas). */
/**
 * The messages that say only that something of the person's changed, here or on another of their
 * devices, and the snapshot's count of each, by which the page reads it again.
 */
const changesCounted = {
  together: "togetherChanges",
  devicesChanged: "devicesChanges",
  lastPlayedChanged: "lastPlayedChanges",
} as const satisfies Record<string, keyof LiveSnapshot>;

/** Whether message only says something of the person's changed (changesCounted). */
function isChangeCounted(
  message: LiveMessage,
): message is Extract<LiveMessage, { readonly type: keyof typeof changesCounted }> {
  return message.type in changesCounted; // not hasOwn, which the cast receiver's Chromium 90 lacks; no type is an Object's own key
}

export type LiveMessage =
  /**
   * The core's answer to the hello (D675 §4, amending D673 §1), before anything else the connection
   * says: the hello is welcomed. The versions, name and release it says are the core's log's.
   */
  | { readonly type: "welcome" }
  | {
      readonly type: "devices";
      readonly deviceIds: readonly number[];
      readonly inFrontDeviceIds: readonly number[];
      readonly receivingDeviceIds: readonly number[];
    }
  | { readonly type: "receive"; readonly receive: CastToReceive }
  /**
   * The cast this device sends now, undefined for none (D364 §6); in the one that ends a cast a person
   * stopped with its receiver still its own, that cast (D686 §1).
   */
  | {
      readonly type: "sending";
      readonly sending?: CastSending | undefined;
      readonly stoppedWithItsReceiver?: { readonly castId: number } | undefined;
    }
  /** The answer to a ping, carrying back its tMono. */
  | { readonly type: "pong"; readonly tMono: number }
  | { readonly type: "signedOut" }
  /** The person's Watch Together part changed, here or on another device of theirs: read it again. */
  | { readonly type: "together" }
  /** The person's devices changed, one renamed or gone: read them again (D752 §6). */
  | { readonly type: "devicesChanged" }
  /** The person hid their last thing played, on any device of theirs: read Home again (D766 §5). */
  | { readonly type: "lastPlayedChanged" }
  /** A guest receiver this device asked a grant for is ready (D684 §1). */
  | { readonly type: "guestReady"; readonly guestReady: GuestReady }
  /**
   * An error in the API's one shape (D675 §8): a message of this page's refused, nothing in it acted
   * on, or the connection ended, its close next, which decides what follows; for unknownKeyCode, the key the core does not
   * know (D673), "" for any other code.
   */
  | {
      readonly type: "error";
      readonly error: SocketError;
      readonly key: string;
    };

/** A list of device ids, which the core's live.Outbound omits where empty (omitempty). */
const idsSchema = optional(array(number()), () => []);

/** The schema of each message the live connection reads, by its type (live.Outbound's). */
const liveSchemas: MessageSchemas<LiveMessage> = new Map<
  string,
  GenericSchema<unknown, LiveMessage>
>([
  ["welcome", object({ type: literal("welcome") })],
  [
    "devices",
    object({
      type: literal("devices"),
      deviceIds: idsSchema,
      inFrontDeviceIds: idsSchema,
      receivingDeviceIds: idsSchema,
    }),
  ],
  ["receive", object({ type: literal("receive"), receive: receiveSchema })],
  // No cast sent is said by sending's absence (live.Outbound's Sending, omitempty), and any other end
  // than a stop with its receiver still its own by stoppedWithItsReceiver's (D686 §1).
  [
    "sending",
    object({
      type: literal("sending"),
      sending: optional(sendingSchema),
      stoppedWithItsReceiver: optional(object({ castId: number() })),
    }),
  ],
  // live.Outbound omits a zero tMono (omitempty).
  ["pong", object({ type: literal("pong"), tMono: optional(number(), 0) })],
  ["signedOut", object({ type: literal("signedOut") })],
  ["together", object({ type: literal("together") })],
  ["devicesChanged", object({ type: literal("devicesChanged") })],
  ["lastPlayedChanged", object({ type: literal("lastPlayedChanged") })],
  [
    "guestReady",
    object({
      type: literal("guestReady"),
      guestReady: object({ receiverDeviceId: number(), receiverName: string() }),
    }),
  ],
  // live.Outbound omits an empty key (omitempty).
  [
    "error",
    object({
      type: literal("error"),
      error: socketErrorSchema,
      key: optional(string(), ""),
    }),
  ],
]);

/** Reads one message the server sent on a live connection (SocketRead). */
export function readLiveMessage(text: string): SocketRead<LiveMessage> {
  return readSocketMessage(liveSchemas, text);
}

/**
 * A key the core does not know (D673): answered as a Watch Together one is, once per key on the page.
 * Refused in the hello, the server closes the socket for policy next, and the connection stops for
 * good (#closed): opened again, it would be refused for ever.
 */
function heardRejected(code: string, key: string): void {
  if (code === unknownKeyCode) {
    heardUnknownKey(key, "live");
  }
}

class PageLiveConnection implements LiveConnection {
  readonly #options: LiveConnectionOptions;
  readonly #listeners = new Set<() => void>();
  readonly #guestReadyListeners = new Set<(ready: GuestReady) => void>();
  #snapshot = startingSnapshot;
  #socket: TogetherSocket | undefined;
  #generation = 0;
  #attempt = 0;
  #unansweredPings = 0;
  #pinger: ReturnType<typeof setInterval> | undefined;
  #reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  #isClosed = true;
  /** Whether the current socket has said hello, after which a move of the tab is said on it. */
  #isGreeted = false;
  /** The tMono of the ping whose answer says nothing was handed on connecting (isReceiveKnown). */
  #receiveKnownPing: number | undefined;
  /** Whether its page was left, its socket given up, until it returns from the back/forward cache. */
  #isLeft = false;
  /** Ends hearing its page; undefined while closed. */
  #stopHearingPage: (() => void) | undefined;
  /** The check of the socket as its page is shown again: the session connection's, one mechanism. */
  /** Reports each kind of message it refuses, once (refusalReporter). */
  readonly #reportRefusal = refusalReporter("live connection");
  readonly #shownCheck = new ShownCheck({
    nowMs: () => Math.round(this.#options.monotonicMs()),
    ping: (tMono) => {
      this.#send({ type: "ping", tMono });
    },
    alive: () => {
      // kept: it answered
    },
    dead: () => {
      this.#generation += 1; // its close, whenever it comes, is not heard
      this.#socket?.close();
      this.#reconnectLater();
    },
  });

  constructor(options: LiveConnectionOptions) {
    this.#options = options;
    const { sendingAtStart } = options;
    if (sendingAtStart !== undefined) {
      this.#snapshot = {
        ...startingSnapshot,
        sending: sendingAtStart.sending,
        isSendingKnown: true,
      };
    }
  }

  readonly snapshot = (): LiveSnapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly hearGuestReady = (listener: (ready: GuestReady) => void): (() => void) => {
    this.#guestReadyListeners.add(listener);
    return () => this.#guestReadyListeners.delete(listener);
  };

  readonly takeReceive = (): void => {
    if (this.#snapshot.receive !== undefined) {
      this.#change({ ...this.#snapshot, receive: undefined });
    }
  };

  readonly showFront = (isInFront: boolean): void => {
    if (this.#isGreeted) {
      this.#send({ type: "front", ...(isInFront ? {} : { isBehind: true }) });
    } // else the hello says it
  };

  readonly open = (): void => {
    this.#isClosed = false;
    this.#isLeft = false;
    this.#attempt = 0;
    this.#stopHearingPage?.();
    this.#stopHearingPage = whenPageChanges(this.#options, {
      shownAgain: (why) => {
        this.#shownAgain(why);
      },
      left: () => {
        this.#leftPage();
      },
      returned: () => {
        this.#returned();
      },
    });
    this.#connect();
  };

  readonly close = (): void => {
    this.#isClosed = true;
    this.#generation += 1;
    this.#stopHearingPage?.();
    this.#stopHearingPage = undefined;
    this.#cancelReconnect();
    clearInterval(this.#pinger);
    this.#shownCheck.stop();
    this.#socket?.close();
    this.#change({ ...this.#snapshot, isConnected: false });
  };

  /**
   * Its page shown again, or the way to the core back: as the session connection does, one waiting to
   * connect again connects now, and a greeted socket is checked (ShownCheck).
   */
  #shownAgain(why: "shown" | "back"): void {
    if (this.#isClosed || this.#isLeft) {
      return;
    }
    if (this.#reconnectTimer !== undefined) {
      this.#cancelReconnect();
      this.#connect();
      return;
    }
    if (this.#isGreeted) {
      this.#shownCheck.start(why);
    }
  }

  /** Its page left: its socket closes at once, and nothing connects until the page is shown again. */
  #leftPage(): void {
    if (this.#isClosed || this.#isLeft) {
      return;
    }
    this.#isLeft = true;
    this.#generation += 1; // its close, whenever it comes, is not heard
    this.#cancelReconnect();
    clearInterval(this.#pinger);
    this.#shownCheck.stop();
    this.#socket?.close();
    this.#socket = undefined;
    this.#change({ ...this.#snapshot, isConnected: false });
  }

  /** Its page shown again after it was left, however it is (whenLeftOrReturned): it connects again at once. */
  #returned(): void {
    if (!this.#isLeft || this.#isClosed) {
      return;
    }
    this.#isLeft = false;
    this.#attempt = 0;
    this.#connect();
  }

  #cancelReconnect(): void {
    clearTimeout(this.#reconnectTimer);
    this.#reconnectTimer = undefined;
  }

  #change(next: LiveSnapshot): void {
    this.#snapshot = next;
    for (const listener of this.#listeners) {
      listener();
    }
  }

  #send(message: Readonly<Record<string, unknown>>): void {
    this.#socket?.send(JSON.stringify(message));
  }

  readonly #ping = (): void => {
    if (this.#unansweredPings >= deadAfterUnansweredPings) {
      this.#generation += 1; // its close, whenever it comes, is not heard
      this.#socket?.close();
      this.#reconnectLater();
      return;
    }
    this.#unansweredPings += 1;
    this.#send({ type: "ping", tMono: Math.max(1, Math.round(this.#options.monotonicMs())) });
  };

  /**
   * A message's text as read, or undefined where it was refused (reported), of an unknown type, or
   * the core's refusal of a key, which is answered here (D673).
   */
  #read(text: string): Exclude<LiveMessage, { readonly type: "error" }> | undefined {
    const read = readLiveMessage(text);
    if (read.outcome === "refused") {
      this.#reportRefusal(read.why);
      return undefined;
    }
    if (read.outcome === "unknown") {
      // A server newer or older than the page sends what it cannot read: dropped, but said at the
      // debug level, so a report shows why an answer never came (the code audit of 2026-11-21, 3).
      noteForTheLog(
        `the live connection dropped a message it cannot read: type ${JSON.stringify(read.type)}`,
      );
      return undefined;
    }
    if (read.message.type === "error") {
      heardRejected(read.message.error.code, read.message.key);
      return undefined;
    }
    return read.message;
  }

  /**
   * Keeps what this device sends now, as message says, and in the same change the cast it says a
   * person stopped with its receiver still its own (D686 §1), so the page reads the two together.
   */
  #heardSending(message: Extract<LiveMessage, { type: "sending" }>): void {
    this.#change({
      ...this.#snapshot,
      sending: message.sending,
      castStoppedWithItsReceiver: message.stoppedWithItsReceiver?.castId,
      isSendingKnown: true,
      isSendingToldOnSocket: true,
    });
  }

  #hear(text: string): void {
    this.#unansweredPings = 0;
    const message = this.#read(text);
    if (message === undefined) {
      return;
    }
    if (isChangeCounted(message)) {
      const counted = changesCounted[message.type];
      this.#change({ ...this.#snapshot, [counted]: this.#snapshot[counted] + 1 });
      return;
    }
    switch (message.type) {
      case "welcome":
        // Its hello taken: connected, though the devices follow (live_socket.go sends them next).
        this.#attempt = 0;
        this.#change({ ...this.#snapshot, isConnected: true });
        return;
      case "devices":
        this.#attempt = 0;
        this.#change({
          ...this.#snapshot,
          isConnected: true,
          deviceIds: message.deviceIds,
          inFrontDeviceIds: message.inFrontDeviceIds,
          receivingDeviceIds: message.receivingDeviceIds,
        });
        this.#askWhetherHanded();
        return;
      case "receive":
        this.#change({ ...this.#snapshot, receive: message.receive, isReceiveKnown: true });
        return;
      case "sending":
        this.#heardSending(message);
        return;
      case "pong":
        this.#heardPong(message.tMono);
        return;
      case "signedOut":
        this.#refused();
        return;
      case "guestReady":
        this.#tellGuestReady(message.guestReady);
        return;
    }
  }

  /** Hands the core's word that a guest receiver is ready to those hearing now (D684 §1). */
  #tellGuestReady(ready: GuestReady): void {
    for (const listener of [...this.#guestReadyListeners]) {
      listener(ready);
    }
  }

  /** A ping answered: the shown check's, or the one whose answer says nothing was handed. */
  #heardPong(tMono: number): void {
    this.#shownCheck.heardPong(tMono);
    if (tMono === this.#receiveKnownPing && !this.#snapshot.isReceiveKnown) {
      this.#change({ ...this.#snapshot, isReceiveKnown: true });
    }
  }

  /**
   * Once the server has told a socket the devices, pings it, once per socket until isReceiveKnown: the
   * server reads the ping only after its connecting is done, so its answer follows any cast it handed.
   */
  #askWhetherHanded(): void {
    if (this.#snapshot.isReceiveKnown || this.#receiveKnownPing !== undefined) {
      return;
    }
    const tMono = Math.max(1, Math.round(this.#options.monotonicMs()));
    this.#receiveKnownPing = tMono;
    this.#send({ type: "ping", tMono });
  }

  /** Stops for good: the server refused the sign-in, or said it ended. */
  #refused(reason?: string): void {
    this.#isClosed = true;
    this.#generation += 1; // its close, whenever it comes, is not heard
    this.#cancelReconnect();
    clearInterval(this.#pinger);
    this.#shownCheck.stop();
    this.#socket?.close();
    this.#change({
      ...this.#snapshot,
      isConnected: false,
      isRefused: true,
      refusalReason: reason === undefined || reason === "" ? undefined : reason,
    });
  }

  #closed(code: number, wasOpened: boolean, reason?: string): void {
    clearInterval(this.#pinger);
    if (this.#isClosed) {
      return;
    }
    if (code === policyViolationCode) {
      this.#refused(reason);
      return;
    }
    this.#reconnectLater(!wasOpened);
  }

  /** Connects again after a wait (nextReconnect): soon, if the socket never opened. */
  #reconnectLater(wasUnreached = false): void {
    clearInterval(this.#pinger);
    this.#shownCheck.stop();
    this.#change({ ...this.#snapshot, isConnected: false });
    clearTimeout(this.#reconnectTimer);
    const next = nextReconnect(this.#attempt, wasUnreached);
    this.#attempt = next.attempt;
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = undefined;
      this.#connect();
    }, next.waitMs);
  }

  #connect(): void {
    this.#generation += 1;
    this.#isGreeted = false;
    this.#receiveKnownPing = undefined; // a socket given up before its answer asks again on the next
    this.#unansweredPings = 0;
    clearInterval(this.#pinger);
    this.#shownCheck.stop();
    this.#socket?.close();
    if (this.#snapshot.isSendingToldOnSocket) {
      this.#change({ ...this.#snapshot, isSendingToldOnSocket: false }); // the new socket says afresh
    }
    const generation = this.#generation;
    const isCurrent = (): boolean => generation === this.#generation;
    let wasOpened = false;
    this.#socket = this.#options.openSocket({
      onOpen: () => {
        if (isCurrent()) {
          wasOpened = true;
          this.#send({
            protocolVersion: coreProtocolVersion,
            type: "hello",
            channel: "live",
            sessionToken: this.#options.sessionToken,
            ...(this.#options.clientScript === undefined
              ? {}
              : { clientScript: this.#options.clientScript }),
            ...(this.#options.name === undefined ? {} : { name: this.#options.name }),
            ...(this.#options.release === undefined ? {} : { release: this.#options.release }),
            ...((this.#options.isInFront?.() ?? true) ? {} : { isBehind: true }),
          });
          this.#isGreeted = true;
          this.#pinger = setInterval(this.#ping, pingEveryMs);
        }
      },
      onMessage: (text) => {
        if (isCurrent()) {
          this.#hear(text);
        }
      },
      onClose: (code, reason) => {
        if (isCurrent()) {
          this.#closed(code, wasOpened, reason);
        }
      },
    });
  }
}

/**
 * A page's live connection, which connects when opened: says hello with the session token and
 * whether its tab is in front, says so again as that changes, keeps the person's connected devices,
 * those in front, the last cast handed to this device and the one it sends, pings as the session
 * socket does, and connects again with a growing wait after a drop, or at once as its page is shown
 * again on a socket that does not answer within shownAnswerWithinMs; its page left, it closes its
 * socket until the page returns; until closed or until the server refuses the sign-in or says it ended.
 */
export function createLiveConnection(options: LiveConnectionOptions): LiveConnection {
  return new PageLiveConnection(options);
}
