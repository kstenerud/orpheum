// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useHasWaited } from "./has-waited.ts";
import { useSendsOn } from "./film-sent-on.ts";
import { CasteePlay } from "./play-castee.tsx";
import { startAtOrResume, type PlayStart } from "./router.ts";
import { useLive } from "./page-live.ts";
import type { PlayedHereFrom } from "./play-opened.ts";
import type { SessionOutput } from "./session-output.ts";
import { playHereFrom, useIsSentKnown, useSessionOutput } from "./session-store.ts";

/**
 * How long a Play page waits to hear from the server whether this device casts before it plays here,
 * in milliseconds: the live connection says so as it opens, a round trip after a page is loaded; a
 * server that has not said by then plays the film here rather than hold it up. A justified constant.
 */
export const sendingKnownWithinMs = 3000;

/**
 * Where a Play page's film plays, the page keeping its place throughout (D364 §3, D384 §2): on a
 * device that casts, it goes on to the receiver, from where start says (PlayStart),
 * and the Play page draws its controls over the castee (CasteePlay, D555 §8); a cast started from
 * the session sheet's Playing on over the page, moving its film, does the same. One played here on purpose
 * (shouldPlayHere), once the server says the device casts nothing, or not within
 * sendingKnownWithinMs, plays here (playHere), as it does again as the cast ends, however it ends,
 * from where the receiver stood (D555 §5): the session store's output says where it plays, and the
 * page only what it does with that. Nothing plays while a cast the tab received before the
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
  const output = useSessionOutput();
  const { isDecided, sendOnCastId, remoteCastId, onSent, onFailed } = useFirstWhere(props, output);
  useSendsOn({ castId: sendOnCastId, isRemote: remoteCastId !== undefined }, props, {
    onSent,
    onFailed,
  });
  const from = useHereFrom(props, output);
  const { isReceivingInDoubt } = useLive();
  if (isReceivingInDoubt || !isDecided) {
    return null; // a cast this tab received before it loaded again, which may be over (D383 §2)
  }
  const { where } = output;
  const castId = where.kind === "another" ? where.cast.castId : undefined;
  if (castId !== undefined && castId === remoteCastId) {
    return (
      <CasteePlay
        key={castId}
        castId={castId}
        fileId={props.fileId}
        onPlayHere={(positionMs, isPaused = false, isTakenBack = false) => {
          playHereFrom(castId, { positionMs, isPaused, isTakenBack });
        }}
      />
    );
  }
  if (castId !== undefined && castId === sendOnCastId) {
    return <p>{t("cast.sendingOn")}</p>;
  }
  return props.playHere(from); // being handed over too: it plays on here until taken (D752 §12)
}

/**
 * Where a Play page's film plays (PlayOrSendOn), as the session store's output says, first decided
 * (isDecided) once the server says what the device sends, or after sendingKnownWithinMs: here when
 * shouldPlayHere or the output is here; the remote at once where the cast on another screen plays
 * this film already; else sent on to it (sendOnCastId), a send that fails playing it here. A cast on
 * another screen that takes this film on later (started from the session sheet's Playing on) makes the page its remote
 * (remoteCastId) for as long as the output is on it, the cast moving on to other films among it.
 */
function useFirstWhere(
  props: { readonly fileId: number; readonly shouldPlayHere: boolean },
  output: SessionOutput,
): {
  readonly isDecided: boolean;
  readonly sendOnCastId: number | undefined;
  readonly remoteCastId: number | undefined;
  readonly onSent: (castId: number) => void;
  readonly onFailed: () => void;
} {
  const isSentKnown = useIsSentKnown();
  const [isDecided, setIsDecided] = useState(props.shouldPlayHere);
  const [sendOnCastId, setSendOnCastId] = useState<number | undefined>(undefined);
  const [remoteCastId, setRemoteCastId] = useState<number | undefined>(undefined);
  const isTimedOut = useTimesOut(!isDecided && !isSentKnown);
  const another = playingElsewhere(output);
  if (!isDecided && (isSentKnown || isTimedOut)) {
    setIsDecided(true);
    setSendOnCastId(isSentKnown ? sentOnBy(another, props.fileId) : undefined);
  } else if (isDecided && takesOn(another, props.fileId, [remoteCastId, sendOnCastId])) {
    setRemoteCastId(another.castId); // a cast that took this film on
  }
  const onSent = useCallback((castId: number) => {
    setRemoteCastId(castId);
  }, []);
  const onFailed = useCallback(() => {
    setSendOnCastId(undefined); // the film plays here, from the page's start
  }, []);
  return { isDecided, sendOnCastId, remoteCastId, onSent, onFailed };
}

/** The cast the output plays on another screen, not over; undefined for none. */
function playingElsewhere(output: SessionOutput): CastSending | undefined {
  const { where } = output;
  return where.kind === "another" && !where.isOver ? where.cast : undefined;
}

/** The cast another to send the film fileId on to: one playing another film; undefined for none. */
function sentOnBy(another: CastSending | undefined, fileId: number): number | undefined {
  return another !== undefined && another.fileId !== fileId ? another.castId : undefined;
}

/** Whether the cast another has taken the film fileId on, a cast none of known. */
function takesOn(
  another: CastSending | undefined,
  fileId: number,
  known: readonly (number | undefined)[],
): another is CastSending {
  return another?.fileId === fileId && !known.includes(another.castId);
}

/**
 * Where the page plays its film here from: the page's start; once a film came back here from another
 * screen since the page opened, where that screen left it (the output's back), the round-th time.
 */
function useHereFrom(
  page: { readonly start: PlayStart; readonly isPaused?: boolean | undefined },
  output: SessionOutput,
): PlayedHereFrom {
  const [roundAtOpen] = useState(output.round);
  const { back } = output;
  const round = back === undefined ? 0 : Math.max(0, output.round - roundAtOpen);
  const { start, isPaused } = page;
  return useMemo((): PlayedHereFrom => {
    if (round === 0 || back === undefined) {
      return { start, round: 0, ...(isPaused === true ? { isPaused } : {}) };
    }
    return {
      // A receiver that said nothing of where it stood: where the person left it (D549 §3).
      start: startAtOrResume(back.positionMs),
      round,
      ...(back.isPaused ? { isPaused: true } : {}),
      ...(back.isTakenBack ? { isTakenBack: true as const } : {}),
    };
  }, [start, isPaused, round, back]);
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
