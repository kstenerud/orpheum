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

import type {
  CastSending,
  CastToReceive,
  GuestReady,
  LiveSnapshot,
  OwnSession,
} from "./live-connection.ts";
import { readSocketMessage, type MessageSchemas, type SocketRead } from "./socket-message.ts";
import { socketErrorSchema, type SocketError } from "./together.ts";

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

/**
 * The messages that say only that something of the person's changed, here or on another of their
 * devices, and the snapshot's count of each, by which the page reads it again.
 */
export const changesCounted: {
  readonly together: "togetherChanges";
  readonly devicesChanged: "devicesChanges";
} = {
  together: "togetherChanges",
  devicesChanged: "devicesChanges",
} as const satisfies Record<string, keyof LiveSnapshot>;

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
    }),
  ],
  // live.Outbound omits a zero tMono (omitempty).
  ["pong", object({ type: literal("pong"), tMono: optional(number(), 0) })],
  ["signedOut", object({ type: literal("signedOut") })],
  ["together", object({ type: literal("together") })],
  ["devicesChanged", object({ type: literal("devicesChanged") })],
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
