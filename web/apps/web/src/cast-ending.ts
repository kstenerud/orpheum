// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's end as a person's press asks for it (D446 §1): the request, tried once more where the
 * first try fails (endCastRetrying), its busy state while asked and why it failed twice, in words.
 * The views that end a cast by a press hold no server client of their own (D647).
 */

import "./cast-words.ts";

import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { endCastRetrying, type CastEnd } from "./cast.ts";
import { problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

/** A cast's end as a press asks for it (useCastEnding). */
export interface CastEnding {
  /** Whether its end is asked for now. */
  readonly isBusy: boolean;
  /** Why the last ask failed, twice tried; undefined where none has. */
  readonly problem: string | undefined;
  /** Asks the cast's end, tried once more where the first try fails, then onEnded. */
  readonly end: () => void;
}

/**
 * The one way a press ends a cast, castId, as reason (D446 §1): the sender's Stop casting, on the
 * remote and in the session sheet's Playing on, its Cancel casting request while a receiver is asked, the castee's
 * Cancel through its start, and the receiver's Stop casting here. Asked once more where its first
 * try fails (endCastRetrying); failing twice, it says why, to try again (principles §28).
 */
export function useCastEnding(castId: number, reason: CastEnd, onEnded?: () => void): CastEnding {
  const { t } = useTranslation();
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  return {
    isBusy,
    problem,
    end: () => {
      runRequest(async () => {
        await endCastRetrying(api, castId, reason);
        onEnded?.();
      });
    },
  };
}

/**
 * What Stop casting asks before it ends a cast that plays, on receiverName (D822; the owner,
 * 2026-12-24: "Anything that would cause a cast to end should have a confirmation"), said once for
 * each that asks it: the bar's ×, the sheet's Stop casting and a guest's. Its Stop casting in the
 * irreversible red, as a confirm's action is (the owner, 2026-12-24: "the stop casting should be red
 * because it's destructive"); the confirm's focus starts on Keep casting.
 */
export function stopCastingQuestion(
  t: TFunction,
  receiverName: string,
): {
  readonly question: string;
  readonly consequence: string;
  readonly cancelLabel: string;
} {
  return {
    question: t("cast.stopQuestion"),
    consequence: t("cast.stopConsequence", { name: receiverName }),
    cancelLabel: t("cast.keepCasting"),
  };
}
