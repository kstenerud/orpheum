// SPDX-License-Identifier: MPL-2.0

/**
 * The cast a host's session ended on this device as it moved to another of theirs, which Take back
 * brings back (D867 §14). A cast to an Orpheum receiver follows the session there and back by itself
 * (the core's FollowingCastsOf), so it is not kept here; a Google Cast or AirPlay one is the browser's
 * own, which it opens only from a press and with its own picker: a Google Cast one by Take back's own
 * press (together-cast-back-press.ts), an AirPlay one by the "Cast to AirPlay again" Take back offers
 * (together-cast-back-offer.tsx). Free of the casting code, so the home page, which notes the move,
 * loads none of it (home-imports.test.ts).
 */

import { useSyncExternalStore } from "react";

import { airPlayHere } from "./airplay-here.ts";
import { readSessionOutput } from "./session-store.ts";

/** A cast the move ended: to a Google Cast device, named, or by AirPlay, whose receiver is unseen. */
type CastBack =
  { readonly kind: "googleCast"; readonly receiverName: string } | { readonly kind: "airPlay" };

/** The cast kept for the session it was taken from, and whether Take back has pressed for it yet. */
interface Kept {
  readonly sessionId: number;
  readonly cast: CastBack;
  readonly isTakenBack: boolean;
}

let kept: Kept | undefined;
const watchers = new Set<() => void>();

function keep(next: Kept | undefined): void {
  kept = next;
  for (const watcher of watchers) {
    watcher();
  }
}

/** The cast this device sends now that a move would end: AirPlay, or one to a Google Cast device. */
function castGoingHere(): CastBack | undefined {
  if (airPlayHere()?.isPlaying() === true) {
    return { kind: "airPlay" };
  }
  const { where } = readSessionOutput();
  return where.kind === "another" && where.cast.isGuestReceiver
    ? { kind: "googleCast", receiverName: where.cast.receiverName }
    : undefined;
}

/** Keeps, as the session sessionId moves away from this device, the cast the move ends here. */
export function keepCastTakenFrom(sessionId: number): void {
  const cast = castGoingHere();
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

/** Whether an AirPlay cast the move ended waits, after Take back, to be cast again. */
export function useAirPlayToCastAgain(): boolean {
  const now = useSyncExternalStore(watchKept, readKept, readKept);
  return now?.isTakenBack === true && now.cast.kind === "airPlay";
}

/**
 * Takes back, at Take back's press of sessionId, the cast its move away ended here: a Google Cast one
 * answered, its receiver's name, and forgotten, for the press to cast again; an AirPlay one kept for
 * the offer to cast it again (useAirPlayToCastAgain). Undefined where there is none to cast at once.
 */
export function takeBackCast(sessionId: number): string | undefined {
  if (kept?.sessionId !== sessionId) {
    return undefined;
  }
  if (kept.cast.kind === "airPlay") {
    keep({ ...kept, isTakenBack: true });
    return undefined;
  }
  const { receiverName } = kept.cast;
  forgetCastTakenFrom();
  return receiverName;
}
