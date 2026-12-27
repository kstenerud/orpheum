// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { AirPlayStart } from "./airplay-entry.tsx";
import { useAirPlayCastBack } from "./together-cast-back-airplay.ts";
import { useGoogleCastBack } from "./together-cast-back-press.ts";
import { forgetCastTakenFrom } from "./together-cast-back.ts";

/**
 * After a move here, the Google Cast or AirPlay cast the move ended on the device it moved from,
 * offered again (D871 §8), each in one press that opens its browser's own picker, where this browser
 * makes that kind of cast; onPicked is told at a pick in Chrome's picker.
 */
export function CastAgainOffer(props: { readonly onPicked: () => void }): JSX.Element {
  return (
    <>
      <GoogleCastAgain onPicked={props.onPicked} />
      <CastBackOffer />
    </>
  );
}

function GoogleCastAgain(props: { readonly onPicked: () => void }): JSX.Element | null {
  const { t } = useTranslation();
  const offered = useGoogleCastBack(props.onPicked);
  if (offered === undefined) {
    return null;
  }
  return (
    <button type="button" className="watch-together__start" onClick={offered.castAgain}>
      {t("watchTogether.googleCastAgain", { receiver: offered.receiverName })}
    </button>
  );
}

/**
 * After Take back or a move here, the AirPlay cast the session's move away ended, offered again in one press, which
 * shows AirPlay's own picker (D867 §14): a page opens AirPlay only from a press. Its receiver is not
 * named: the page never learns it. Gone once AirPlay plays, by this press or the person's own, and
 * where this tab offers no AirPlay (useAirPlayCastBack), as Cast's menu's AirPlay is
 * (airplay-entry.tsx).
 */
function CastBackOffer(): JSX.Element | null {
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
