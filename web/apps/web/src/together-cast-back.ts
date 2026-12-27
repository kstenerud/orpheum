// SPDX-License-Identifier: MPL-2.0

/**
 * The cast a host's session ended on this device as it moved to another of theirs, which Take back
 * brings back (D867 §14). A cast to an Orpheum receiver follows the session there and back by itself
 * (the core's FollowingCastsOf), so it is not kept here; a Google Cast or AirPlay one is the browser's
 * own, which it opens only from a press and with its own picker: a Google Cast one by Take back's own
 * press (together-cast-back-press.ts), an AirPlay one by the "Cast to AirPlay again" Take back offers
 * (together-cast-back-offer.tsx). A move of a session here from another device offers, in the same
 * way, the cast the server says that device's browser made, which the move ended (offerCastAgain,
 * D871 §8): a Google Cast one by a "Cast to ‹name› again" press of its own. Free of the casting code,
 * so the home page, which notes the move, loads none of it (home-imports.test.ts).
 */

import type { Casting } from "@orpheum/sdk/together-casting";
import { useSyncExternalStore } from "react";

import { castingMadeHere } from "./casting-made-here.ts";

/** The cast kept for the session it was taken from, and whether Take back has pressed for it yet. */
interface Kept {
  readonly sessionId: number;
  readonly cast: Casting;
  readonly isTakenBack: boolean;
}

let kept: Kept | undefined;
/** The session whose Take back press cast again a cast kept here: its answer offers no other. */
let castBackPressedFor: number | undefined;
const watchers = new Set<() => void>();

function keep(next: Kept | undefined): void {
  kept = next;
  for (const watcher of watchers) {
    watcher();
  }
}

/** Keeps, as the session sessionId moves away from this device, the cast the move ends here. */
export function keepCastTakenFrom(sessionId: number): void {
  const cast = castingMadeHere();
  keep(cast === undefined ? undefined : { sessionId, cast, isTakenBack: false });
}

/** Forgets the cast kept, brought back or let go. */
export function forgetCastTakenFrom(): void {
  keep(undefined);
}

function watchKept(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

function readKept(): Kept | undefined {
  return kept;
}

/** Whether an AirPlay cast the move ended waits, after Take back or a move here, to be cast again. */
export function useAirPlayToCastAgain(): boolean {
  const now = useSyncExternalStore(watchKept, readKept, readKept);
  return now?.isTakenBack === true && now.cast.kind === "airPlay";
}

/**
 * The receiver's name of the Google Cast cast a move here ended on the device it moved from, waiting
 * to be cast again (offerCastAgain); undefined for none.
 */
export function useGoogleCastToCastAgain(): string | undefined {
  const now = useSyncExternalStore(watchKept, readKept, readKept);
  return now?.isTakenBack === true && now.cast.kind === "googleCast"
    ? now.cast.receiverName
    : undefined;
}

/** A cast a move's answer offers again (castAgain), as the API says it. */
export interface CastAgain {
  readonly kind: "googleCast" | "airPlay";
  readonly receiverName?: string;
}

/**
 * Offers again, after session sessionId moved here, the cast its answer says the device it moved from
 * made, which the move ended (D871 §8): AirPlay, or to a Google Cast device it names. None where the
 * answer says none, or where this device's own Take back cast again the one it kept.
 */
export function offerCastAgain(sessionId: number, castAgain: CastAgain | undefined): void {
  const wasCastBack = castBackPressedFor === sessionId;
  castBackPressedFor = undefined;
  if (castAgain === undefined || wasCastBack) {
    return;
  }
  const name = castAgain.receiverName ?? "";
  if (castAgain.kind === "googleCast" && name === "") {
    return;
  }
  const cast: Casting =
    castAgain.kind === "airPlay" ? { kind: "airPlay" } : { kind: "googleCast", receiverName: name };
  keep({ sessionId, cast, isTakenBack: true });
}

/**
 * Takes back, at Take back's press of sessionId, the cast its move away ended here: a Google Cast one
 * answered, its receiver's name, and forgotten, for the press to cast again; an AirPlay one kept for
 * the offer to cast it again (useAirPlayToCastAgain). Undefined where there is none to cast at once.
 */
export function takeBackCast(sessionId: number): string | undefined {
  if (kept?.sessionId !== sessionId) {
    castBackPressedFor = undefined;
    return undefined;
  }
  castBackPressedFor = sessionId;
  if (kept.cast.kind === "airPlay") {
    keep({ ...kept, isTakenBack: true });
    return undefined;
  }
  const { receiverName } = kept.cast;
  forgetCastTakenFrom();
  return receiverName;
}
