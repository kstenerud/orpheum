// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { grantOriginOf, noLog } from "./airplay.ts";
import { AirPlayStart } from "./airplay-entry.tsx";
import { useAirPlayHere, useIsOnAirPlay } from "./airplay-here.ts";
import { useServices } from "./services.ts";
import { forgetCastTakenFrom, useAirPlayToCastAgain } from "./together-cast-back.ts";

/**
 * After Take back, the AirPlay cast the session's move away ended, offered again in one press, which
 * shows AirPlay's own picker (D867 §14): a page opens AirPlay only from a press. Its receiver is not
 * named: the page never learns it. Gone once AirPlay plays, by this press or the person's own, and
 * where this tab offers no AirPlay (airPlayHere), as Cast's menu's AirPlay is (airplay-entry.tsx).
 */
export function CastBackOffer(): JSX.Element | null {
  const { t } = useTranslation();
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
    return null;
  }
  return (
    <AirPlayStart
      here={here}
      origin={origin}
      label={t("watchTogether.airPlayAgain")}
      onPressed={forgetCastTakenFrom}
    />
  );
}
