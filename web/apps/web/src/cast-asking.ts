// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's asking as its sender waits for its receiver to take it (cast-to.tsx's AwaitingAnswer,
 * D468 §1, §3): taken, ended before, lost or unanswered, each settled once.
 */

import "./cast-words.ts";

import type { CastSending, TogetherEndReason } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { castTakenWithinMs } from "./cast.ts";
import { useCastRequests } from "./cast-requests.ts";
import type { Asking } from "./cast-starts.ts";
import { useLatest } from "./latest.ts";
import { useToken } from "./services.ts";
import { useTogether } from "./use-together.ts";

/**
 * Settles the asking of a cast this page started (AwaitingAnswer) once: taken, said by the live
 * connection; ended before, said in a line (onNotTaken); lost, the live connection no longer saying
 * it is sent; or given up on after castTakenWithinMs, the cast then ended. Returns the settling, for
 * Cancel casting request's end.
 */
export function useSettlesTheAsking(
  asking: Asking,
  sending: CastSending | undefined,
  onNotTaken: (said: string) => void,
): (said: string | undefined) => boolean {
  const { t } = useTranslation();
  const { endRetrying } = useCastRequests();
  const token = useToken();
  const { cast, name } = asking;
  const { snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: "panel",
  });
  const isSent = sending?.castId === cast.castId;
  const isTaken = isSent && sending.isAccepted;
  const endReason = snapshot?.status === "ended" ? snapshot.endReason : undefined;
  const settle = useSettlesOnce(onNotTaken);
  const isLost = useIsLost(isSent);
  useEffect(() => {
    if (isTaken) {
      settle(undefined); // the casting page shows the session from now on
    } else if (endReason !== undefined) {
      settle(notTakenText(t, endReason, name));
    } else if (isLost) {
      settle(t("cast.over.lost"));
    }
  }, [isTaken, endReason, isLost, name, t, settle]);
  const unansweredText = t("cast.answered.unanswered", { name });
  const unansweredRef = useLatest(unansweredText);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (settle(unansweredRef.current)) {
        // Failing twice, the core ends it itself once it is unanswered past live.UnansweredAfter.
        endRetrying(cast.castId, "unanswered").catch(() => undefined);
      }
    }, castTakenWithinMs);
    return () => {
      clearTimeout(timer);
    };
  }, [endRetrying, cast.castId, settle, unansweredRef]);
  return settle;
}

/**
 * Settles a cast's asking once: what it is given then says why it was not taken (onNotTaken), or
 * undefined for taken, which says nothing; true the first time, false after.
 */
function useSettlesOnce(onNotTaken: (said: string) => void): (said: string | undefined) => boolean {
  const toldRef = useLatest(onNotTaken);
  const isSettledRef = useRef(false);
  return useCallback(
    (said: string | undefined) => {
      if (isSettledRef.current) {
        return false;
      }
      isSettledRef.current = true;
      if (said !== undefined) {
        toldRef.current(said);
      }
      return true;
    },
    [toldRef],
  );
}

/** Whether a cast the live connection said this device sends (isSent) no longer is. */
function useIsLost(isSent: boolean): boolean {
  const [wasSent, setWasSent] = useState(false);
  if (isSent && !wasSent) {
    setWasSent(true);
  }
  return wasSent && !isSent;
}

/** What a sender says of a cast that ended before its receiver took it. */
function notTakenText(t: TFunction, reason: TogetherEndReason, name: string): string {
  if (reason === "declined") {
    return t("cast.answered.declined", { name });
  }
  return reason === "unanswered"
    ? t("cast.answered.unanswered", { name })
    : t("cast.answered.ended", { name });
}
