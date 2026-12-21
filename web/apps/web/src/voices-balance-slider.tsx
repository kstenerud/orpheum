// SPDX-License-Identifier: MPL-2.0

import "./voices-balance-slider.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { setVoicesBalance, useVoicesBalance } from "./voices-balance.ts";
import { VolumeRange } from "./volume-range.tsx";

/**
 * The Voices ↔ Film slider in Watching with › Your sound (D768 §1), in the film's volume's place:
 * Voices at its left end, Film at its right, as its name reads. Toward Voices every other person's
 * voice plays louder, toward Film quieter; the film's own volume is never touched (D768 §2), so it
 * does the same on an iPhone. Kept on this device (D768 §3).
 */
export function VoicesBalanceSlider(): JSX.Element {
  const { t } = useTranslation();
  const balance = useVoicesBalance();
  return (
    <div className="voices-balance">
      <span className="voices-balance__end" aria-hidden="true">
        {t("together.voice.balanceVoices")}
      </span>
      <VolumeRange
        value={1 - balance}
        most={1}
        label={t("together.voice.balance")}
        onChange={(along) => {
          setVoicesBalance(1 - along);
        }}
      />
      <span className="voices-balance__end" aria-hidden="true">
        {t("together.voice.balanceFilm")}
      </span>
    </div>
  );
}
