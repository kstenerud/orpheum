// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useOpenedAs } from "./around-file.ts";
import { useCastRequests } from "./cast-requests.ts";
import type { PlaysHereFrom } from "./castee-session.tsx";
import { useHasWaited } from "./cast-to.tsx";
import { useLatest } from "./latest.ts";
import { useLive } from "./live.tsx";
import { CasteePlay } from "./play-castee.tsx";
import { startAtOrResume, startPositionMsOf, type PlayStart } from "./router.ts";
import { useWatching } from "./watching.ts";

/**
 * How long a Play page waits to hear from the server whether this device casts before it plays here,
 * in milliseconds: the live connection says so as it opens, a round trip after a page is loaded; a
 * server that has not said by then plays the film here rather than hold it up. A justified constant.
 */
export const sendingKnownWithinMs = 3000;

/**
 * Where the Play page's film plays here from (PlayStart); paused there where isPaused, as a cast's
 * receiver had it as its sender took the film over (D385 §2).
 */
export interface PlayedHereFrom {
  readonly start: PlayStart;
  readonly isPaused?: boolean;
  /** Whether it comes back from a cast its person was watching until now (PlaysHereFrom, D633). */
  readonly isTakenBack?: true;
  /** Which time the page plays it here, so playing it again here starts its playback afresh. */
  readonly round: number;
}

/**
 * Where a Play page's film plays, the page keeping its place throughout (D364 §3, D384 §2): on a
 * device that casts, it goes on to the receiver, from where start says (PlayStart),
 * and the Play page draws its controls over the castee (CasteePlay, D555 §8); a cast started from
 * Cast's dialog over the page, moving its film, does the same. One played here on purpose
 * (shouldPlayHere), once the server says the device casts nothing, or not within
 * sendingKnownWithinMs, plays here (playHere), as it does again as the cast ends, however it ends,
 * from where the receiver stood (D555 §5). Nothing plays while a cast the tab received before the
 * page loaded again is in doubt (Live's isReceivingInDoubt, D383 §2).
 */
export function PlayOrSendOn(props: {
  readonly fileId: number;
  readonly start: PlayStart;
  /** Whether the film played here waits paused at its start (PlayedHereFrom). */
  readonly isPaused?: boolean | undefined;
  readonly shouldPlayHere: boolean;
  readonly playHere: (from: PlayedHereFrom) => ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const { where, playHereFrom, sentTo } = useWhereItPlays(props);
  useSendsOn(where, props, { onSent: sentTo, onFailed: playHereFrom });
  const { isReceivingInDoubt } = useLive();
  if (isReceivingInDoubt) {
    return null; // a cast this tab received before it loaded again, which may be over (D383 §2)
  }
  switch (where.kind) {
    case "here":
      return props.playHere(where.from);
    case "sending":
      return <p>{t("cast.sendingOn")}</p>;
    case "remote":
      return (
        <CasteePlay
          key={where.castId}
          castId={where.castId}
          fileId={props.fileId}
          onPlayHere={playHereFrom}
        />
      );
    case "unknown":
      return null;
  }
}

/** Where a Play page's film plays: here; sent on to cast castId's receiver; its remote; unknown. */
type PlaysWhere =
  | { readonly kind: "here"; readonly from: PlayedHereFrom; readonly leftCastId?: number }
  | { readonly kind: "sending"; readonly castId: number }
  | { readonly kind: "remote"; readonly castId: number }
  | { readonly kind: "unknown" };

/**
 * Where a Play page's film plays (PlayOrSendOn), first decided once the server says what the device
 * sends, or after sendingKnownWithinMs: here when shouldPlayHere or the device sends no cast its
 * receiver took; the remote at once where that cast plays this film already; else sent on.
 * Playing here, a cast that takes this film on (started from Cast's dialog) makes the page its
 * remote; playHereFrom plays it here again, as the cast ends.
 */
function useWhereItPlays(props: {
  readonly start: PlayStart;
  readonly isPaused?: boolean | undefined;
  readonly fileId: number;
  readonly shouldPlayHere: boolean;
}): {
  readonly where: PlaysWhere;
  readonly playHereFrom: PlaysHereFrom;
  /** The film went on to the cast castId's receiver: the page is its remote. */
  readonly sentTo: (castId: number) => void;
} {
  const { sending, isSendingKnown } = useLive();
  const [where, setWhere] = useState<PlaysWhere>(() =>
    props.shouldPlayHere
      ? hereFrom(props.start, 0, { isPaused: props.isPaused })
      : { kind: "unknown" },
  );
  const isTimedOut = useTimesOut(where.kind === "unknown" && !isSendingKnown);
  const taken = sending?.isAccepted === true ? sending : undefined;
  if (where.kind === "unknown" && (isSendingKnown || isTimedOut)) {
    setWhere(firstWhere(isSendingKnown ? taken : undefined, props));
  } else if (isTakenOn(where, taken, props.fileId)) {
    setWhere({ kind: "remote", castId: taken.castId }); // a cast that took this film on
  }
  const playHereFrom = useCallback<PlaysHereFrom>((atMs, isPaused, isTakenBack) => {
    setWhere((now) => ({
      // A receiver that said nothing of where it stood: where the person left it (D549 §3).
      ...hereFrom(startAtOrResume(atMs), now.kind === "here" ? now.from.round + 1 : 1, {
        isPaused,
        isTakenBack,
      }),
      ...(now.kind === "remote" || now.kind === "sending" ? { leftCastId: now.castId } : {}),
    }));
  }, []);
  const sentTo = useCallback((castId: number) => {
    setWhere({ kind: "remote", castId });
  }, []);
  return { where, playHereFrom, sentTo };
}

/**
 * Whether taken, a cast its receiver took, took on the page's film fileId: from Cast's dialog as it
 * played here, not one it played here from, or from an ended remote's Cast again (D553 §2).
 */
function isTakenOn(
  where: PlaysWhere,
  taken: CastSending | undefined,
  fileId: number,
): taken is CastSending {
  if (where.kind !== "here" && where.kind !== "remote") {
    return false;
  }
  const leftCastId = where.kind === "remote" ? where.castId : where.leftCastId;
  return taken?.fileId === fileId && taken.castId !== leftCastId;
}

/** Playing here from start, the round-th time, paused there where isPaused, taken back where isTakenBack. */
function hereFrom(
  start: PlayStart,
  round: number,
  how: { readonly isPaused?: boolean | undefined; readonly isTakenBack?: boolean | undefined },
): PlaysWhere {
  const { isPaused, isTakenBack } = how;
  return {
    kind: "here",
    from: {
      start,
      round,
      ...(isPaused === true ? { isPaused } : {}),
      ...(isTakenBack === true ? { isTakenBack } : {}),
    },
  };
}

/** Where the page's film plays first, given the cast taken, if any, its receiver having taken it. */
function firstWhere(
  taken: CastSending | undefined,
  page: {
    readonly start: PlayStart;
    readonly isPaused?: boolean | undefined;
    readonly fileId: number;
  },
): PlaysWhere {
  if (taken === undefined) {
    return hereFrom(page.start, 0, { isPaused: page.isPaused });
  }
  return taken.fileId === page.fileId
    ? { kind: "remote", castId: taken.castId }
    : { kind: "sending", castId: taken.castId };
}

/** Whether sendingKnownWithinMs has gone by while isWaiting: once it has, for good. */
function useTimesOut(isWaiting: boolean): boolean {
  const hasWaited = useHasWaited(isWaiting, sendingKnownWithinMs);
  const [isTimedOut, setIsTimedOut] = useState(false);
  if (hasWaited && !isTimedOut) {
    setIsTimedOut(true);
  }
  return isTimedOut;
}

/**
 * Sends the film on to the cast's receiver, from its start, once where says it is sent, telling onSent, the
 * page then its remote; a send that fails plays it here (onFailed). The film's warm-up, preload and
 * playback here are let go of while the page is a remote (watching.ts's sentAway).
 */
function useSendsOn(
  where: PlaysWhere,
  film: { readonly fileId: number; readonly start: PlayStart },
  ways: {
    readonly onSent: (castId: number) => void;
    readonly onFailed: (atMs: number | undefined) => void;
  },
): void {
  const { playIn } = useCastRequests();
  const watching = useWatching();
  const { fileId, start } = film;
  const itemId = useOpenedAs(); // the title it plays as (B0 question 20)
  const castId = where.kind === "sending" ? where.castId : undefined;
  const sentRef = useRef<number | undefined>(undefined);
  const waysRef = useLatest(ways);
  useEffect(() => {
    if (castId === undefined || sentRef.current === castId) {
      return;
    }
    sentRef.current = castId;
    playIn(castId, { fileId, itemId, start }).then(
      () => {
        waysRef.current.onSent(castId);
      },
      () => {
        waysRef.current.onFailed(startPositionMsOf(start));
      },
    );
  }, [playIn, castId, fileId, itemId, start, waysRef]);
  const isRemote = where.kind === "remote";
  useEffect(() => {
    if (isRemote) {
      watching.sentAway(fileId);
    }
  }, [watching, isRemote, fileId]);
}
