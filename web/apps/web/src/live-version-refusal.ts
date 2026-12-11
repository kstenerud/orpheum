// SPDX-License-Identifier: MPL-2.0

/**
 * The page's live connection refused for its hello's version (D675 §9–10): the page reloads once, in
 * the tab's one mark, as an out-of-date page does, never under a film; where no reload mends it, it
 * says why, in D586's words where the core gives them. A connection welcomed forgets the mark.
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { forgetRefusedHello, reloadsForRefusedHello } from "./newer-client.ts";
import { showNotice } from "./notice.ts";
import { versionRefusalWords } from "./version-words.ts";

/** Answers the live connection, welcomed (isConnected) or refused for refusalReason, the code. */
export function useAnswersLiveVersionRefusal(
  isConnected: boolean,
  refusalReason: string | undefined,
): void {
  const { t } = useTranslation();
  useEffect(() => {
    if (isConnected) {
      forgetRefusedHello();
      return undefined;
    }
    if (refusalReason !== "versionMismatch") {
      return undefined;
    }
    if (
      reloadsForRefusedHello(
        "the core refused its live connection's hello for its protocol version",
      )
    ) {
      return undefined;
    }
    let isCurrent = true;
    void versionRefusalWords(t("update.liveCouldNotConnect"), t).then((words) => {
      if (isCurrent) {
        showNotice(words);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [isConnected, refusalReason, t]);
}
