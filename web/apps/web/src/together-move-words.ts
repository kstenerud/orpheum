// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";

import type { HostedElsewhere } from "./session-store.ts";

/** What a move's question says: its heading, what the move does, and the one cast it ends. */
export interface MoveWords {
  readonly question: string;
  readonly consequence: string;
  readonly lines: { readonly text: string; readonly isLoud: boolean }[];
}

/**
 * The question asked at a Watch Together press on a device the person's session is not on (D867 §14):
 * where it is, and that Host from here moves it here, the one cast that move ends named. A device
 * sends at most one cast (D337 §6), so a cast the server knows is the only one; with none, an AirPlay
 * cast, the browser's own and unseen by the server, is said inside the question and nowhere else.
 */
export function hostHereWords(t: TFunction, elsewhere: HostedElsewhere): MoveWords {
  const { deviceName } = elsewhere;
  const receiver = elsewhere.castsEnding?.[0];
  return {
    question:
      deviceName === undefined
        ? t("watchTogether.sessionOnUnnamed")
        : t("watchTogether.sessionOn", { device: deviceName }),
    consequence: t("watchTogether.hostHereMoves"),
    lines: [
      {
        text:
          receiver === undefined
            ? t("watchTogether.airPlayEnds")
            : t("watchTogether.castEnds", { receiver }),
        isLoud: false,
      },
    ],
  };
}
