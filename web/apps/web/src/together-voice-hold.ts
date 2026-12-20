// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { createContext, use, useEffect, type Context } from "react";

import type { Membership } from "./together-storage.ts";
import type { VoiceInUse } from "./use-voice.ts";
import type { useTogether } from "./use-together.ts";

// A guest's session as the holder above their page keeps it (together-voice.tsx's
// GuestSessionHolder), and how a page asks for it: the behaviour the holder and its pages share.

/**
 * A guest's session as the holder above their page keeps it (GuestSessionHolder): this device's
 * connection to it as a playback device, what that knows now, and the guest's voice in it.
 */
export interface GuestSession {
  readonly sessionId: number;
  readonly connection: ReturnType<typeof useTogether>["connection"];
  readonly snapshot: TogetherSnapshot | undefined;
  readonly voice: VoiceInUse;
}

/** What a page showing a guest's session asks its holder for: whose, and whether it had its tap. */
export interface GuestClaim {
  readonly membership: Membership;
  readonly hasHadATap: boolean;
}

/** A GuestSessionHolder: the session it holds, and the claim by which a page asks for it. */
export interface GuestHold {
  readonly held: GuestSession | undefined;
  /** Asks for claim's session, held until the returned release. */
  readonly claim: (claim: GuestClaim) => () => void;
}

/** The holder above a page showing a guest's session (GuestSessionHolder), if any. */
export const GuestHoldContext: Context<GuestHold | undefined> = createContext<
  GuestHold | undefined
>(undefined);

/**
 * Hands value to the holder above as it changes, by onValue, and undefined as the component holding
 * it goes: how the tab's voice and a guest's session, each kept by a component of its own, reach
 * the provider that shares them (SessionVoiceProvider, GuestSessionHolder).
 */
export function useHandsUpWhileHeld<T>(value: T, onValue: (value: T | undefined) => void): void {
  useEffect(() => {
    onValue(value);
  }, [onValue, value]);
  useEffect(
    () => () => {
      onValue(undefined);
    },
    [onValue],
  );
}

/** Whether a GuestSessionHolder is above this page. */
export function useHasGuestSessionHolder(): boolean {
  return use(GuestHoldContext) !== undefined;
}

/**
 * The guest's session by membership, held for this page by the GuestSessionHolder above it while it
 * shows it, hasHadATap saying whether the page had its tap; undefined until held.
 */
export function useGuestSession(
  membership: Membership,
  hasHadATap: boolean,
): GuestSession | undefined {
  const hold = use(GuestHoldContext);
  if (hold === undefined) {
    throw new Error("useGuestSession needs a GuestSessionHolder above it");
  }
  const { claim } = hold;
  const { sessionId, credential } = membership;
  useEffect(
    () => claim({ membership: { sessionId, credential }, hasHadATap }),
    [claim, sessionId, credential, hasHadATap],
  );
  return heldFor(hold, sessionId);
}

/**
 * The guest's session by membership as it is already held for a page showing it, not asked for:
 * what a page about to show it knows of it; undefined while none is held.
 */
export function useHeldGuestSession(membership: Membership | undefined): GuestSession | undefined {
  const hold = use(GuestHoldContext);
  return hold === undefined || membership === undefined
    ? undefined
    : heldFor(hold, membership.sessionId);
}

/** The session hold holds, if it is sessionId's. */
function heldFor(hold: GuestHold, sessionId: number): GuestSession | undefined {
  return hold.held?.sessionId === sessionId ? hold.held : undefined;
}
