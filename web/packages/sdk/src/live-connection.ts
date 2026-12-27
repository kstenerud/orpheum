// SPDX-License-Identifier: MPL-2.0

/**
 * A signed-in page's live connection (D337 §2; plans/cast-to-device.md §3): a second socket to the
 * session socket's address, opened with a hello of its own, so it travels wherever that one does.
 * The core keeps which of a person's devices are connected now by it, tells each of their pages when
 * that changes, and hands a device a cast to receive on it.
 */

import {
  changesCounted,
  isChangeCounted,
  readLiveMessage,
  type CastSending,
  type CastToReceive,
  type GuestReady,
  type LiveMessage,
  type OwnSession,
} from "./live-messages.ts";
import { noteForTheLog } from "./problem.ts";
import { refusalReporter } from "./socket-message.ts";
import { ShownCheck } from "./shown-check.ts";
import { whenPageChanges, type PageOfConnection } from "./shown-page.ts";
import { deadAfterUnansweredPings, nextReconnect, pingEveryMs } from "./together-connection.ts";
import {
  coreProtocolVersion,
  unknownKeyCode,
  type OpenTogetherSocket,
  type TogetherSocket,
} from "./together.ts";
import { heardUnknownKey } from "./together-unknown-key.ts";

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
  /**
   * The cast that the sending message which ended it said went on from another device of the
   * person's, a move having taken it along (D871 §6), until the next sending message: this device
   * lets go of its Google Cast session without stopping the receiver. Undefined for any other end.
   */
  readonly castMovedOn: number | undefined;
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
   * changed, on this device or another of theirs, and the connection came back, whatever it missed:
   * each time, the page reads it again.
   */
  readonly togetherChanges: number;
  /**
   * How many times the server has said, since the page loaded, that the person's devices changed: one
   * renamed, signed out or removed, on any of their devices, and the connection came back, whatever
   * it missed. Each time, the page reads them again (D752 §6).
   */
  readonly devicesChanges: number;
  /**
   * How many times the server has said, since the page loaded, that what a device of the person's
   * plays changed, a film put on, paused or closed, a cast from it, and the connection came back,
   * whatever it missed. Each time, the pill's sheet reads it again (D872 §1).
   */
  readonly playingChanges: number;
  /**
   * This device's own session, as last handed; undefined until handed, and for a device with none,
   * a guest receiver's (D829 §2). A socket opened again hands it again, by a new credential.
   */
  readonly ownSession: OwnSession | undefined;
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
  castMovedOn: undefined,
  isSendingKnown: false,
  isSendingToldOnSocket: false,
  isReceiveKnown: false,
  isRefused: false,
  refusalReason: undefined,
  togetherChanges: 0,
  devicesChanges: 0,
  playingChanges: 0,
  ownSession: undefined,
};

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
  /** Whether a hello of this connection's has been taken before (welcome). */
  #wasWelcomed = false;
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
   * person stopped with its receiver still its own (D686 §1), or handed on to another device (D871 §6),
   * so the page reads the two together.
   */
  #heardSending(message: Extract<LiveMessage, { type: "sending" }>): void {
    this.#change({
      ...this.#snapshot,
      sending: message.sending,
      castStoppedWithItsReceiver: message.stoppedWithItsReceiver?.castId,
      castMovedOn: message.movedOn?.castId,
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
    this.#act(message);
  }

  /**
   * The changes counted as missed, at a hello taken again: what the server said while the socket was
   * away, or forgot as it started again, is not said again, so the page reads it all again. A
   * television's page offered to take its person's place in a session for as long as it stayed
   * open, the session lost with the core's restart (the walk on staging, 2026-12-27).
   */
  #missedWhileAway():
    Pick<LiveSnapshot, "togetherChanges" | "devicesChanges" | "playingChanges"> | undefined {
    if (!this.#wasWelcomed) {
      return undefined;
    }
    const { togetherChanges, devicesChanges, playingChanges } = this.#snapshot;
    return {
      togetherChanges: togetherChanges + 1,
      devicesChanges: devicesChanges + 1,
      playingChanges: playingChanges + 1,
    };
  }

  /** Acts on a message that says more than a change counted (changesCounted). */
  #act(
    message: Exclude<LiveMessage, { readonly type: "error" | keyof typeof changesCounted }>,
  ): void {
    switch (message.type) {
      case "welcome":
        // Its hello taken: connected, though the devices follow (live_socket.go sends them next).
        this.#attempt = 0;
        this.#change({ ...this.#snapshot, isConnected: true, ...this.#missedWhileAway() });
        this.#wasWelcomed = true;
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
      case "ownSession":
        this.#change({ ...this.#snapshot, ownSession: message.ownSession });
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
