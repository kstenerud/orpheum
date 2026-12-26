// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";

/**
 * Host from here's question where the move ends casts: each cast that cannot follow named, and an
 * AirPlay cast, the browser's own and unseen by the server, said in general (D867 §7). The seat's Use
 * it here asks it too, in its own question (together-seat.tsx, D867 §14). A module of its own, so
 * the seat's screen does not pull Watching with into its bundle.
 */
export function castsEndingWords(
  t: TFunction,
  deviceName: string | undefined,
  castsEnding: readonly string[],
): {
  question: string;
  consequence: string;
  lines: { text: string; isLoud: boolean }[];
} {
  return {
    question: t("watchTogether.hostHereQuestion"),
    consequence:
      deviceName === undefined
        ? t("watchTogether.hostHereConsequenceUnnamed")
        : t("watchTogether.hostHereConsequence", { device: deviceName }),
    lines: [
      ...castsEnding.map((receiver) => ({
        text: t("watchTogether.castEnds", { receiver }),
        isLoud: false,
      })),
      { text: t("watchTogether.airPlayEnds"), isLoud: false },
    ],
  };
}
