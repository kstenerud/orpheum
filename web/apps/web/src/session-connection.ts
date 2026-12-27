// SPDX-License-Identifier: MPL-2.0

import type { DeviceRole, OpenTogetherSocket } from "@orpheum/sdk/together";
import { createTogetherConnection } from "@orpheum/sdk/together-connection";

import { builtScriptOf } from "./app-update.ts";
import { tellCastingMadeHere } from "./casting-made-here.ts";
import { monotonicMs } from "./monotonic-clock.ts";
import { thisDeviceName } from "./device.ts";
import { pageClaims } from "./page-build.ts";
import { feedSession } from "./session-store.ts";

// The page's one Watch Together connection of each membership (D759): the server counts each socket as a
// device, so a page that opened one for its bar, one for what plays and one for its voice showed as
// three of its person's devices. Every part of the page that reads the session holds the one
// connection; it opens as the first holds it and closes as the last lets it go, and its role is what
// the page does now: "video" while a player plays, "both" while that player's person talks too, and
// "panel" else. Only this module makes a page's connection (session-connection.test.ts says so).

/** The page's connection of a membership: everything a reader or the voice uses of it. */
export type PageConnection = ReturnType<typeof createTogetherConnection>;

export { monotonicMs };

/** Which connection: the membership's, through the page's way to the core. */
export interface ConnectionOf {
  readonly credential: string;
  /** A signed-in host's session token, which goes in the hello too (D243 §2). */
  readonly sessionToken: string | undefined;
  readonly openSocket: OpenTogetherSocket;
  readonly pathBack: ((listener: () => void) => () => void) | undefined;
}

/** What one holder needs of the connection. */
export interface ConnectionPart {
  /** Whether it plays the session's film: a player. */
  readonly isPlayer: boolean;
  /** Whether it takes the others' voice calls: the page's voice. */
  readonly isVoice: boolean;
  /** How often it would have the device say where it is, in ms; undefined for the connection's own. */
  readonly stateEveryMs?: number | undefined;
}

/** A hold on the page's connection, until released. */
export interface ConnectionHold {
  readonly connection: PageConnection;
  /** Says what the holder needs of it now. */
  readonly setPart: (part: ConnectionPart) => void;
  /** Lets it go: the connection closes once nothing holds it. */
  readonly release: () => void;
}

interface Held {
  readonly connection: PageConnection;
  readonly parts: Map<object, ConnectionPart>;
  detach: (() => void) | undefined;
  /** Whether it had ended, the session over for it, as its last holder let it go. */
  wasEnded: boolean;
}

// By the socket's opener first, so a page made anew with other services (a test's) makes its own.
const helds = new WeakMap<OpenTogetherSocket, Map<string, Held>>();

function keyOf(of: ConnectionOf): string {
  return `${of.credential}\n${of.sessionToken ?? ""}`;
}

function heldOf(of: ConnectionOf, isRead: boolean): Held {
  let byKey = helds.get(of.openSocket);
  if (byKey === undefined) {
    byKey = new Map();
    helds.set(of.openSocket, byKey);
  }
  const key = keyOf(of);
  let held = byKey.get(key);
  // One whose session had ended for it as its last holder let it go is spent: a reader drawn anew,
  // as by Join again after the page was sent away for the host's connection, reads a new one, not
  // the end it had (as a reader with a connection of its own once did). One merely let go is kept,
  // and a hold takes the one there, so that a reader holds the one it read as it was drawn: a page's
  // cast press let go as its ready page holds, or a reader let go and held again (React's checks).
  if (held === undefined || (isRead && held.parts.size === 0 && held.wasEnded)) {
    held = { connection: madeFor(of), parts: new Map(), detach: undefined, wasEnded: false };
    byKey.set(key, held);
  }
  return held;
}

function madeFor(of: ConnectionOf): PageConnection {
  return createTogetherConnection({
    credential: of.credential,
    // The script the page runs, under a discovery's loader too, so the core's log ties what a device
    // did to its build (a guest's AirPlay grant, VQ364, was logged with client="").
    clientScript: builtScriptOf(document),
    ...pageClaims(document),
    deviceName: thisDeviceName(),
    sessionToken: of.sessionToken,
    role: "panel", // until a holder says it plays (roleOf)
    openSocket: of.openSocket,
    monotonicMs,
    // Shown again, its socket is checked at once: an unlocked phone's may have died unseen.
    page: document,
    // The way to the core back, it connects again at once: its media plays on meanwhile.
    pathBack: of.pathBack,
    // Left, perhaps for the back/forward cache, its socket closes at once and the lead passes, as
    // closing the tab does; back from that cache, it connects again (the owner, 2026-10-29).
    leftPage: window,
  });
}

/**
 * The role of a device whose parts are parts: "video" while one plays, "both" while one plays and
 * one talks (the others call only "panel" and "both" devices), else "panel".
 */
function roleOf(parts: Iterable<ConnectionPart>): DeviceRole {
  let hasPlayer = false;
  let hasVoice = false;
  for (const part of parts) {
    hasPlayer ||= part.isPlayer;
    hasVoice ||= part.isVoice;
  }
  if (!hasPlayer) {
    return "panel";
  }
  return hasVoice ? "both" : "video";
}

/** The shortest interval any part asks for, undefined if none asks. */
function stateEveryMsOf(parts: Iterable<ConnectionPart>): number | undefined {
  let shortest: number | undefined;
  for (const { stateEveryMs } of parts) {
    if (stateEveryMs !== undefined && (shortest === undefined || stateEveryMs < shortest)) {
      shortest = stateEveryMs;
    }
  }
  return shortest;
}

function sayParts(held: Held): void {
  held.connection.setRole(roleOf(held.parts.values()));
  held.connection.setStateEveryMs(stateEveryMsOf(held.parts.values()));
}

/**
 * The page's connection of the membership, made here the first time it is asked for and kept, opened
 * only while held (holdConnection): what a reader shows before its hold begins.
 */
export function connectionOf(of: ConnectionOf): PageConnection {
  return heldOf(of, true).connection;
}

/**
 * Holds the page's connection of the membership for part: opened and fed to the session's one store
 * (session-store.ts) as the first holder holds it, its role and interval those of every part held,
 * and closed as the last lets it go, sending nothing: leaving stops no film for anyone (D364 §15).
 */
export function holdConnection(of: ConnectionOf, part: ConnectionPart): ConnectionHold {
  const held = heldOf(of, false);
  const holder = {};
  held.parts.set(holder, part);
  sayParts(held);
  if (held.detach === undefined) {
    const stopFeeding = feedSession(of.credential, held.connection);
    const stopTellingCasting = tellCastingMadeHere(held.connection);
    held.detach = () => {
      stopTellingCasting();
      stopFeeding();
    };
    held.connection.open();
  }
  return {
    connection: held.connection,
    setPart: (next) => {
      if (held.parts.has(holder)) {
        held.parts.set(holder, next);
        sayParts(held);
      }
    },
    release: () => {
      if (!held.parts.delete(holder)) {
        return;
      }
      if (held.parts.size > 0) {
        sayParts(held);
        return;
      }
      held.wasEnded = held.connection.snapshot().status === "ended";
      held.connection.close();
      held.detach?.();
      held.detach = undefined;
    },
  };
}
