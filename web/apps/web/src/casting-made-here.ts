// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this tab's browser makes itself, AirPlay or to a Google Cast device, which the core never
 * sends: what a move of the session away from this device ends here (together-cast-back.ts), and what
 * the page's connection says as it changes, for a move to offer the device moved to again (D871 §8).
 * Free of the casting code, as the home page holds a connection too (home-imports.test.ts).
 */

import type { Casting, TellsCasting } from "@orpheum/sdk/together-casting";

import { airPlayHere, watchAirPlay } from "./airplay-here.ts";
import { readSessionOutput, subscribeToTogether } from "./session-store.ts";

/** The cast this tab's browser makes now: AirPlay, or one to a Google Cast device; undefined for none. */
export function castingMadeHere(): Casting | undefined {
  if (airPlayHere()?.isPlaying() === true) {
    return { kind: "airPlay" };
  }
  const { where } = readSessionOutput();
  return where.kind === "another" && where.cast.isGuestReceiver
    ? { kind: "googleCast", receiverName: where.cast.receiverName }
    : undefined;
}

/**
 * Has connection say the cast this tab's browser makes, now and as it changes, till the returned
 * function stops it (D871 §8). The connection says it only as it changes, and again as it connects.
 */
export function tellCastingMadeHere(connection: TellsCasting): () => void {
  const tell = (): void => {
    connection.setCasting(castingMadeHere());
  };
  tell();
  const stopAirPlay = watchAirPlay(tell);
  const stopSession = subscribeToTogether(tell);
  return () => {
    stopAirPlay();
    stopSession();
  };
}
