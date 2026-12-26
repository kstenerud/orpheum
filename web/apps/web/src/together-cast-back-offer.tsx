// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { AirPlayStart } from "./airplay-entry.tsx";
import { useAirPlayCastBack } from "./together-cast-back-airplay.ts";
import { forgetCastTakenFrom } from "./together-cast-back.ts";

/**
 * After Take back, the AirPlay cast the session's move away ended, offered again in one press, which
 * shows AirPlay's own picker (D867 §14): a page opens AirPlay only from a press. Its receiver is not
 * named: the page never learns it. Gone once AirPlay plays, by this press or the person's own, and
 * where this tab offers no AirPlay (useAirPlayCastBack), as Cast's menu's AirPlay is
 * (airplay-entry.tsx).
 */
export function CastBackOffer(): JSX.Element | null {
  const { t } = useTranslation();
  const offered = useAirPlayCastBack();
  if (offered === undefined) {
    return null;
  }
  return (
    <AirPlayStart
      here={offered.here}
      origin={offered.origin}
      label={t("watchTogether.airPlayAgain")}
      onPressed={forgetCastTakenFrom}
    />
  );
}
