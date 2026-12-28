// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's asking as its sender waits for its receiver to take it (cast-to.tsx's AwaitingAnswer,
 * D468 §1, §3): the session store's hand-over (startHandOver) as the page sees it, settled once.
 */

import "./cast-words.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCastRequests } from "./cast-requests.ts";
import { endCastSessionOf } from "./google-cast.ts";
import type { Asking } from "./cast-starts.ts";
import { useLatest } from "./latest.ts";
import { useToken } from "./services.ts";
import type { HandOverEnd } from "./session-output.ts";
import { cancelHandOver, endHandOver, startHandOver, useSessionOutput } from "./session-store.ts";
import { useTogether } from "./use-together.ts";

/**
 * Hands the film over to the asking's screen (startHandOver) and settles the asking once, as the
 * store's output says it went (onSettled): taken, the output on that screen, said as undefined; ended
 * before, lost, or given up on at the hand-over's 30 s, said in a line. Returns the settling, for
 * Cancel casting request's end, which cancels the hand-over.
 */
export function useSettlesTheAsking(
  asking: Asking,
  onSettled: (said: string | undefined) => void,
): (said: string | undefined) => boolean {
  const { t } = useTranslation();
  const { endRetrying } = useCastRequests();
  const token = useToken();
  const { cast, name, sentFromPositionMs } = asking;
  const { castId } = cast;
  const { snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: "panel",
  });
  const told = snapshot?.status === "ended" ? snapshot.endReason : undefined;
  // the cast's own session let go for the Watch Together part it moved to, the cast going on (D555 §2)
  const endReason = told === "castMoved" ? undefined : told;
  const settle = useSettlesOnce(onSettled);
  const output = useSessionOutput();
  useEffect(() => {
    startHandOver(castId, { name, sentFromPositionMs }, () => {
      // Failing twice, the core ends it itself once it is unanswered past live.UnansweredAfter.
      endRetrying(castId, "unanswered").catch(() => undefined);
    });
  }, [castId, name, sentFromPositionMs, endRetrying]);
  useEffect(() => {
    if (endReason !== undefined) {
      endHandOver(castId, handOverEndOf(endReason));
    }
  }, [castId, endReason]);
  const { where, ended } = output;
  const isTaken = where.kind === "another" && where.cast.castId === castId;
  const endedReason = where.kind === "here" && ended?.castId === castId ? ended.reason : undefined;
  useEffect(() => {
    if (isTaken) {
      settle(undefined); // the casting page shows the session from now on
    } else if (endedReason !== undefined) {
      settle(notTakenText(t, endedReason, name));
    }
  }, [isTaken, endedReason, name, t, settle]);
  return useCallback(
    (said: string | undefined) => {
      cancelHandOver(castId);
      return settle(said);
    },
    [castId, settle],
  );
}

/**
 * Settles a cast's asking once, told onSettled: what it is given says why it was not taken, or
 * undefined for taken; true the first time, false after.
 */
function useSettlesOnce(
  onSettled: (said: string | undefined) => void,
): (said: string | undefined) => boolean {
  const toldRef = useLatest(onSettled);
  const isSettledRef = useRef(false);
  return useCallback(
    (said: string | undefined) => {
      if (isSettledRef.current) {
        return false;
      }
      isSettledRef.current = true;
      toldRef.current(said);
      return true;
    },
    [toldRef],
  );
}

/** How the session's end ends the hand-over: the screen's no, no answer, or its other end. */
function handOverEndOf(reason: TogetherEndReason): HandOverEnd {
  if (reason === "declined" || reason === "unanswered") {
    return reason;
  }
  return "ended";
}

/** What a sender says of a cast that ended before its receiver took it. */
function notTakenText(t: TFunction, reason: HandOverEnd, name: string): string {
  switch (reason) {
    case "declined":
      return t("cast.answered.declined", { name });
    case "unanswered":
      return t("cast.answered.unanswered", { name });
    case "ended":
      return t("cast.answered.ended", { name });
    case "lost":
      return t("cast.over.lost");
  }
}

/**
 * The cast Cast's menu asks its receiver to take (asking), what was said of the last one not taken
 * (answered) and its castId (settledCastId); settled says how one went: taken (said undefined), the
 * asking over and nothing said, or not taken, its Cast session ended.
 */
export interface SettledAsking {
  readonly asking: Asking | undefined;
  readonly setAsking: (asking: Asking | undefined) => void;
  readonly answered: string | undefined;
  readonly setAnswered: (said: string | undefined) => void;
  readonly settledCastId: number | undefined;
  readonly settled: (castId: number, said: string | undefined) => void;
}

/** The asking of each cast the Local devices sheet starts, and how each settles (SettledAsking). */
export function useSettledAsking(): SettledAsking {
  const [asking, setAsking] = useState<Asking | undefined>(undefined);
  const [answered, setAnswered] = useState<string | undefined>(undefined);
  const [settledCastId, setSettledCastId] = useState<number | undefined>(undefined);
  const settled = (castId: number, said: string | undefined): void => {
    setAsking(undefined); // taken, the sheet stays open: its rows say where it plays (D875)
    if (said === undefined) {
      return;
    }
    endCastSessionOf(castId); // a Google Cast device's, which did not take it
    setSettledCastId(castId);
    setAnswered(said);
  };
  return { asking, setAsking, answered, setAnswered, settledCastId, settled };
}
