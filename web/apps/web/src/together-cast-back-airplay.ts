// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";

import { grantOriginOf, noLog } from "./airplay.ts";
import { useAirPlayHere, useIsOnAirPlay, type AirPlayHere } from "./airplay-here.ts";
import { useServices } from "./services.ts";
import { forgetCastTakenFrom, useAirPlayToCastAgain } from "./together-cast-back.ts";

/**
 * Whether, after Take back, the AirPlay cast the session's move away ended is offered again (D867
 * §14), and where its press goes: undefined once AirPlay plays, by the offer or the person's own
 * press, which forgets the cast kept, and where this tab offers no AirPlay (airPlayHere).
 */
export function useAirPlayCastBack(): { here: AirPlayHere; origin: string } | undefined {
  const { pathMoves } = useServices();
  const isOffered = useAirPlayToCastAgain();
  const here = useAirPlayHere();
  const isOn = useIsOnAirPlay();
  const [origin] = useState(() => grantOriginOf(pathMoves, globalThis.location.origin, noLog));
  useEffect(() => {
    if (isOffered && isOn) {
      forgetCastTakenFrom();
    }
  }, [isOffered, isOn]);
  if (!isOffered || isOn || here === undefined || origin === undefined) {
    return undefined;
  }
  return { here, origin };
}
