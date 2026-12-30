// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of look-again.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { identifyProblemText } from "./candidate-chooser-model.ts";
import { dateTimeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { useItemLookAgain, type ItemLookAgain } from "./identify-requests.ts";

/** An item's Look again, and what the last one said. */
export interface LookingAgain {
  /** What the last look again said was asked; "" before one has answered. */
  readonly note: string;
  readonly refresh: () => void;
  readonly refreshing: ItemLookAgain["requestState"];
}

/**
 * Looking the item itemId up again at its provider (POST /items/{id}/refresh), Needs a match's and a
 * title's ⋮'s alike (D857), and what the last look said it asked.
 */
export function useLookAgain(itemId: number): LookingAgain {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  const { lookAgain, requestState: refreshing } = useItemLookAgain(itemId, (cause) =>
    identifyProblemText(t, cause),
  );
  const refresh = (): void => {
    setNote("");
    lookAgain((waiting) => {
      // While TMDB is not answering, the refresh says what it waits for, and since when (D231 §12).
      setNote(
        waiting === undefined
          ? t("identify.refreshed")
          : t("identify.refreshedWaiting", {
              name: waiting.name,
              since: dateTimeText(waiting.downAtMs, i18n.language),
            }),
      );
    });
  };
  return { note, refresh, refreshing };
}
