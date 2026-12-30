// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-leave.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./now-playing-words.ts";
import { useTranslation } from "react-i18next";

/** The question's words, the pop-up's and the ‹'s alike (P18). */
export function useLeaveWords(): {
  readonly question: string;
  readonly consequence: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
} {
  const { t } = useTranslation();
  return {
    question: t("together.leaveQuestion"),
    consequence: t("together.leaveConsequence"),
    confirmLabel: t("together.leave"),
    cancelLabel: t("nowPlaying.keepWatching"),
  };
}
