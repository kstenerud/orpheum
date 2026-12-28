// SPDX-License-Identifier: MPL-2.0

/**
 * The messages the server sends on a page's live connection (live-connection.ts), each as its schema
 * reads it: live.Outbound's, by its type.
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

import { readSocketMessage, type MessageSchemas, type SocketRead } from "./socket-message.ts";
import { socketErrorSchema, type SocketError } from "./together.ts";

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
   * is in (D555 §2, §7). The credential is the one the receiver holds, handed again while the cast
   * stays in its session and still admits it, and a new one as the cast moves to another session or
   * lets the one held go (D871 §3, §10).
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
  /** What it shows in a poster's place (D876): its poster, else the still above the "No poster" mark. */
  readonly posterSha256?: string | undefined;
  readonly noPosterStillSha256?: string | undefined;
  /** Whether the receiver said Use, asked once (D364 §2). */
  readonly isAccepted: boolean;
  /**
   * Whether the receiver is a guest receiver (D465 §1): a Chromecast's, in no devices message, which
   * its sender hears by the cast's session alone (D550 §2).
   */
  readonly isGuestReceiver: boolean;
}

/**
 * The play session of this device's own, which it plays alone through (D771 §1, D829 §1): found
 * again by the device's id, so each connection, each tab's among them (D829 §3), has the same session
 * by a credential of its own, new at each socket. The credential is a secret: kept in memory, never
 * stored or logged.
 */
export interface OwnSession {
  readonly sessionId: number;
  readonly membershipCredential: string;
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
 * A sending message's cast, as the core's live.Sending sends it: every field but isGuestReceiver and
 * the poster's two, which are omitted where false or none (omitempty).
 */
export const sendingSchema: GenericSchema<unknown, CastSending> = object({
  castId: number(),
  receiverDeviceId: number(),
  receiverName: string(),
  fileId: number(),
  itemName: string(),
  durationMs: number(),
  posterSha256: optional(string()),
  noPosterStillSha256: optional(string()),
  isAccepted: boolean(),
  isGuestReceiver: optional(boolean(), false),
});

/**
 * The messages that say only that something of the person's changed, here or on another of their
 * devices, and the snapshot's count of each, by which the page reads it again.
 */
export const changesCounted: {
  readonly together: "togetherChanges";
  readonly devicesChanged: "devicesChanges";
  readonly playing: "playingChanges";
} = {
  together: "togetherChanges",
  devicesChanged: "devicesChanges",
  playing: "playingChanges",
} as const;

/** Whether message only says something of the person's changed (changesCounted). */
export function isChangeCounted(
  message: LiveMessage,
): message is Extract<LiveMessage, { readonly type: keyof typeof changesCounted }> {
  return message.type in changesCounted; // not hasOwn, which the cast receiver's Chromium 90 lacks; no type is an Object's own key
}

/** One message the server sends on a live connection, as its schema reads it (liveSchemas). */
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
   * stopped with its receiver still its own, that cast (D686 §1); in the one that hands a cast on to
   * another device of the person's, as a move took it along, that cast (movedOn, D871 §6).
   */
  | {
      readonly type: "sending";
      readonly sending?: CastSending | undefined;
      readonly stoppedWithItsReceiver?: { readonly castId: number } | undefined;
      readonly movedOn?: { readonly castId: number } | undefined;
    }
  /** The answer to a ping, carrying back its tMono. */
  | { readonly type: "pong"; readonly tMono: number }
  | { readonly type: "signedOut" }
  /** The person's Watch Together part changed, here or on another device of theirs: read it again. */
  | { readonly type: "together" }
  /** The person's devices changed, one renamed or gone: read them again (D752 §6). */
  | { readonly type: "devicesChanged" }
  /** What a device of the person's plays changed, here or on another: read it again (D872 §1). */
  | { readonly type: "playing" }
  /** A guest receiver this device asked a grant for is ready (D684 §1). */
  | { readonly type: "guestReady"; readonly guestReady: GuestReady }
  /** This device's own session, handed as the connection opens (D829 §1). */
  | { readonly type: "ownSession"; readonly ownSession: OwnSession }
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
      movedOn: optional(object({ castId: number() })),
    }),
  ],
  // live.Outbound omits a zero tMono (omitempty).
  ["pong", object({ type: literal("pong"), tMono: optional(number(), 0) })],
  ["signedOut", object({ type: literal("signedOut") })],
  ["together", object({ type: literal("together") })],
  ["devicesChanged", object({ type: literal("devicesChanged") })],
  ["playing", object({ type: literal("playing") })],
  [
    "guestReady",
    object({
      type: literal("guestReady"),
      guestReady: object({ receiverDeviceId: number(), receiverName: string() }),
    }),
  ],
  [
    "ownSession",
    object({
      type: literal("ownSession"),
      ownSession: object({
        sessionId: number(),
        membershipCredential: pipe(string(), nonEmpty()),
      }),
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
