// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-messages";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ChromecastConnectingOverTheFilm } from "./chromecast-connecting.tsx";
import { useChromecastConnecting } from "./google-cast-connecting.ts";
import { useHasWaited } from "./has-waited.ts";
import { useSendsOn } from "./film-sent-on.ts";
import { CasteePlay } from "./play-castee.tsx";
import { startAtOrResume, type PlayStart } from "./router.ts";
import { useLive } from "./page-live.ts";
import type { PlayedHereFrom } from "./play-opened.ts";
import { isPausedHere, positionPlayedHere } from "./playing-here.ts";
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
 * page loaded again is in doubt (Live's isReceivingInDoubt, D383 §2), nor while a Chromecast picked
 * before the page opened is connecting, which the page says with its Cancel and then sends the film
 * to (D854 §1). A cast with no film made while the film plays here takes it over from where it
 * stands (D854 §2).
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
  const { isDecided, sendOnCastId, remoteCastId, takenFrom, onSent, onFailed } = useFirstWhere(
    props,
    output,
  );
  const page = takenFrom ?? props; // where the page's film stands, as a cast took it over or not
  const sent = { fileId: props.fileId, start: page.start };
  useSendsOn({ castId: sendOnCastId, isRemote: remoteCastId !== undefined }, sent, {
    onSent,
    onFailed,
  });
  const from = useHereFrom(page, output);
  const { isReceivingInDoubt } = useLive();
  if (isReceivingInDoubt || !isDecided) {
    // A cast this tab received before it loaded again, which may be over (D383 §2), or a Chromecast
    // still connecting (D854 §1).
    return <ChromecastConnectingOverTheFilm />;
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
 * (isDecided) once no Chromecast is connecting (D854 §1: Play pressed while one connected played
 * here, the cast then made with no film) and the server says what the device sends, or after
 * sendingKnownWithinMs: here when
 * shouldPlayHere or the output is here; the remote at once where the cast on another screen plays
 * this film already; else sent on to it (sendOnCastId), a send that fails playing it here. A cast on
 * another screen that takes this film on later (started from the session sheet's Playing on) makes the page its remote
 * (remoteCastId) for as long as the output is on it, the cast moving on to other films among it; one
 * made later with no film, while the film plays here, is sent it from where it stands here
 * (takenFrom; D854 §2), once: a send that fails plays it here from there.
 */
function useFirstWhere(
  props: { readonly fileId: number; readonly shouldPlayHere: boolean },
  output: SessionOutput,
): {
  readonly isDecided: boolean;
  readonly sendOnCastId: number | undefined;
  readonly remoteCastId: number | undefined;
  readonly takenFrom: TakenFrom | undefined;
  readonly onSent: (castId: number) => void;
  readonly onFailed: () => void;
} {
  const isSentKnown = useIsSentKnown();
  const [isDecided, setIsDecided] = useState(props.shouldPlayHere);
  const [sendOnCastId, setSendOnCastId] = useState<number | undefined>(undefined);
  const [remoteCastId, setRemoteCastId] = useState<number | undefined>(undefined);
  const isTimedOut = useTimesOut(!isDecided && !isSentKnown);
  const isConnecting = useChromecastConnecting() !== undefined;
  const another = playingElsewhere(output);
  const [passedCastId, setPassedCastId] = usePassedCastId(isSentKnown, another);
  const [takenFrom, setTakenFrom] = useState<TakenFrom | undefined>(undefined);
  if (isToDecide(isDecided, isConnecting, isSentKnown || isTimedOut)) {
    setIsDecided(true);
    setSendOnCastId(isSentKnown ? sentOnBy(another, props.fileId) : undefined);
    setPassedCastId(another?.castId);
  } else if (isDecided && takesOn(another, props.fileId, [remoteCastId, sendOnCastId])) {
    setRemoteCastId(another.castId); // a cast that took this film on
  } else if (
    isDecided &&
    isMadeWithNoFilmOver(another, [remoteCastId, sendOnCastId, passedCastId])
  ) {
    setPassedCastId(another.castId);
    setSendOnCastId(another.castId);
    setTakenFrom(standsHere(props.fileId));
  }
  const onSent = useCallback((castId: number) => {
    setRemoteCastId(castId);
  }, []);
  const onFailed = useCallback(() => {
    setSendOnCastId(undefined); // the film plays here, from the page's start
  }, []);
  return { isDecided, sendOnCastId, remoteCastId, takenFrom, onSent, onFailed };
}

/**
 * The cast on another screen a Play page never sends its film to as one made with no film (D854 §2):
 * the one the server's first word on what the device sends named, made before the page could play
 * anything here, and then each one the page decided on or took over (setPassed).
 */
function usePassedCastId(
  isSentKnown: boolean,
  another: CastSending | undefined,
): readonly [number | undefined, (castId: number | undefined) => void] {
  const [isFirstWordHeard, setIsFirstWordHeard] = useState(isSentKnown);
  const [passedCastId, setPassedCastId] = useState(isSentKnown ? another?.castId : undefined);
  if (!isFirstWordHeard && isSentKnown) {
    setIsFirstWordHeard(true);
    setPassedCastId(another?.castId);
    return [another?.castId, setPassedCastId]; // this render already, not only the next
  }
  return [passedCastId, setPassedCastId];
}

/**
 * Whether a Play page decides now where its film plays (useFirstWhere): once, with no Chromecast
 * connecting (D854 §1), and the server's word in or waited for (isWordIn).
 */
function isToDecide(isDecided: boolean, isConnecting: boolean, isWordIn: boolean): boolean {
  return !isDecided && !isConnecting && isWordIn;
}

/** Where a film taken over by a cast stood here as it was (D854 §2). */
interface TakenFrom {
  readonly start: PlayStart;
  readonly isPaused: boolean;
}

/** Where the film fileId stands here now: from where the page started it, where nothing is known. */
function standsHere(fileId: number): TakenFrom {
  return { start: startAtOrResume(positionPlayedHere(fileId)), isPaused: isPausedHere(fileId) };
}

/**
 * Whether the cast another was made with no film over a film playing here, a cast none of known
 * (D854 §2); none is, while known holds a cast the page sends to or is the remote of.
 */
function isMadeWithNoFilmOver(
  another: CastSending | undefined,
  known: readonly [number | undefined, number | undefined, number | undefined],
): another is CastSending {
  const [remoteCastId, sendOnCastId] = known;
  return (
    another?.fileId === 0 &&
    remoteCastId === undefined &&
    sendOnCastId === undefined &&
    !known.includes(another.castId)
  );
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
