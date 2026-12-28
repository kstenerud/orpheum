// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's end as its remote's Play page has it (play-castee.tsx, D555 §5): the cast's session
 * joined and how it ended, where its receiver last stood, and the film swapped back here at its end.
 */

import { noteForTheLog } from "@orpheum/sdk/problem";
import { pingEveryMs } from "@orpheum/sdk/together-connection";
import {
  expectedGroupPositionMs,
  type TogetherSnapshot,
} from "@orpheum/sdk/together-connection-snapshot";
import { leaderOf } from "@orpheum/sdk/together-roster";
import { useEffect, useRef, type RefObject } from "react";

import { tellsOfCoreVersionStop } from "./cast-version-stop.ts";
import "./cast-words.ts";
import { endAskedOf, takeEndAnswerOf, type Cast } from "./cast.ts";
import { i18n } from "./i18n.ts";
import { useLatest } from "./latest.ts";
import { useMyCastsRead } from "./my-casts-read.ts";
import { showNotice } from "./notice.ts";
import { useLive } from "./page-live.ts";
import { isPausedHere, positionPlayedHere } from "./playing-here.ts";
import type { ReopenAt } from "./reopen.ts";
import { useServices, useToken } from "./services.ts";
import { usePositionNow } from "./session-position.ts";
import { goesHomeTakenOver } from "./together-own-let-go.ts";
import type { Resource } from "./use-resource.ts";
import { monotonicMs, useTogether } from "./use-together.ts";

/**
 * Plays the page's film here again, from positionMs, or where the person left it where undefined, paused
 * there where isPaused; isTakenBack where it comes back from a cast its person was watching until
 * now, a restart in the middle of play (D633).
 */
export type PlaysHereFrom = (
  positionMs: number | undefined,
  isPaused?: boolean,
  isTakenBack?: boolean,
) => void;

/**
 * How far before the roster lost a receiver its last word came, plus how far it likely got past it
 * (D552 §2). The server takes a device for gone once it has sent nothing for three of its pings
 * (silenceLimit, internal/core/api/together_socket.go, held to the client's pingEveryMs by
 * TestTogether_TheSilenceLimitIsThreeOfTheClientsPings), so the receiver's last word came three gaps
 * before the roster lost it; a television switched off played on from that word for at most the one
 * gap before the ping it never sent. Two gaps back from the loss, then: a little behind what the
 * person last saw, never ahead of it (the owner, 2026-11-25: "It's fine to be off by an amount; we
 * just want to remain close to where it's likely to be"). A receiver whose page closed in order,
 * heard at once, is placed two gaps behind by the same rule, and scanned ahead from.
 */
const lostBeforeGoneMs = 2 * pingEveryMs;

/**
 * Where the receiver last stood while a device led the session the remote works, the cast's or,
 * while this tab hosts Watch Together, that session (D364 §11): its film's position, moved on by the
 * clock, and whether it was paused, kept at each render while a device leads. Control taken back,
 * the cast ends as it stands. The receiver gone, it led no more once the server found its connection
 * lost, and where it stood then is where it likely got to (D552 §2): its position lostBeforeGoneMs
 * before the roster lost it, never short of where its last group report placed it, and never where
 * the clock has moved a cast's session on to since, which is not held for want of a player (D385
 * §3: "The caster doesn't need to get its position exactly right").
 */
export function useWhereItStood(
  snapshot: TogetherSnapshot | undefined,
): RefObject<ReopenAt | undefined> {
  const positionMs = usePositionNow(snapshot);
  const stoodRef = useRef<ReopenAt | undefined>(undefined);
  const wasLedRef = useRef(false);
  const isLed =
    snapshot !== undefined && snapshot.status !== "ended" && leaderOf(snapshot) !== undefined;
  const isPaused = snapshot?.group?.state === "paused";
  useEffect(() => {
    if (isLed && positionMs !== undefined) {
      stoodRef.current = { positionMs, isPaused };
    } else if (wasLedRef.current && snapshot !== undefined && snapshot.status !== "ended") {
      // The leader lost while the session goes on: the receiver gone, where it likely got to.
      const lostMonoMs = Math.max(monotonicMs() - lostBeforeGoneMs, snapshot.groupReceivedMonoMs);
      const likelyPositionMs = expectedGroupPositionMs(snapshot, lostMonoMs);
      if (likelyPositionMs !== undefined) {
        stoodRef.current = { positionMs: likelyPositionMs, isPaused };
      }
    }
    wasLedRef.current = isLed;
  }, [isLed, positionMs, isPaused, snapshot]);
  return stoodRef;
}

/**
 * How a cast ended, as its remote says it: why, and where its video stood, and whether paused, where
 * its session said (stood), and where its receiver, ending it, said its film stood (told: carried by
 * the core with the end, the receiver's own place, not its session's guess).
 */
export interface CastEnd {
  readonly reason: string;
  readonly stood: ReopenAt | undefined;
  readonly told?: ReopenAt | undefined;
  /** The device of the person's that took the cast's film over, ending the cast (D872 §5). */
  readonly movedTo?: string | undefined;
}

/**
 * The cast castId's session, joined as this device's remote by a credential read from the server for
 * it: what it says, and how it ended once it has (ended, as by Stop casting in the session sheet's Playing on, or no
 * longer the server's); and this device's casts as read for it, which name its title (useCastTitle).
 * The cast moved into its person's part in a Watch Together session, its own session let go
 * ("castMoved", D555 §2, §7), is no end: its casts are read again, what they showed kept meanwhile,
 * and the remote joins the session it moved to by the credential read for it (the walk on staging,
 * 2026-11-25: it said "Casting ended" while the receiver played on).
 */
export function useCastSession(castId: number): {
  /** The credential the remote joins the cast's session by; undefined until read. */
  readonly credential: string | undefined;
  readonly connection: ReturnType<typeof useTogether>["connection"];
  readonly snapshot: ReturnType<typeof useTogether>["snapshot"];
  readonly over: CastEnd | undefined;
  readonly casts: Resource<readonly Cast[]>;
} {
  const token = useToken();
  // The cast started here handed its answer; only a page loaded anew asks (D478).
  const [casts, readCastsAgain] = useMyCastsRead(castId);
  const own =
    casts.state === "loaded"
      ? casts.value.find((each) => each.castId === castId && each.isSender)
      : undefined;
  const { connection, snapshot } = useTogether({
    credential: own?.membershipCredential,
    sessionToken: token,
    role: "panel",
  });
  const told = snapshot?.status === "ended" ? snapshot.endReason : undefined;
  const isMoved = told === "castMoved";
  useEffect(() => {
    if (isMoved) {
      readCastsAgain();
    }
  }, [isMoved, readCastsAgain]);
  const endReason = isMoved ? undefined : told;
  const isGone = casts.state === "loaded" && own === undefined;
  return {
    credential: own?.membershipCredential,
    connection,
    snapshot,
    casts,
    over: endOf({
      endReason,
      isGone,
      stood: () => standsNow(snapshot),
      told: snapshot?.endPlace,
      movedTo: snapshot?.endMovedTo,
    }),
  };
}

/**
 * How a cast ended, from its session's end or its absence, and where it stood (stood, as its session
 * says it now, read only once it has ended; told, as its receiver said ending it, and movedTo, the
 * device that took it over, of its session's end alone); undefined while it lasts.
 */
function endOf(cast: {
  readonly endReason: string | undefined;
  readonly isGone: boolean;
  readonly stood: () => ReopenAt | undefined;
  readonly told: ReopenAt | undefined;
  readonly movedTo: string | undefined;
}): CastEnd | undefined {
  const { endReason, isGone, stood, told, movedTo } = cast;
  if (endReason === undefined && !isGone) {
    return undefined;
  }
  if (endReason === undefined) {
    // Not "gone", the session's own end as the server no longer knows it: a page opened anew on a
    // cast long over says nothing of it (D555 §5), where a live one's loss is unexpected (D875 §16).
    return { reason: "unlisted", stood: stood() };
  }
  return { reason: endReason, stood: stood(), told, movedTo };
}

/**
 * Whether the cast's end sends the page home (useGoesHomeOnceCastTakenOver), not swapped back here:
 * another device of the person's took over the film cast from this device's own session, the tab in
 * no Watch Together session, whose own end says where its place moved.
 */
function isGoneHomeAt(over: CastEnd, isInASession: boolean): boolean {
  return over.movedTo !== undefined && !isInASession;
}

/**
 * Goes home once another device of the person's took over the film this device cast, ending the cast
 * or moving it to that device (D872 §5): the server names the device, and the home page says it took
 * the film over, with Take back, as the player does (useGoesHomeOnceTakenOver), the film not swapped
 * back here (useSwapsBackAtTheEnd). Take back moves this device's own session, the one the film was
 * cast from, kept as the live connection last handed it (VQ590, walked on staging: a phone casting to
 * a Chromecast stayed, paused, and said nothing). The tab in a Watch Together session, the session's
 * own end says where its place moved.
 */
export function useGoesHomeOnceCastTakenOver(
  over: CastEnd | undefined,
  isInASession: boolean,
): void {
  const { navigation } = useServices();
  const ownSessionId = useLive().ownSession?.sessionId;
  const ownSessionIdRef = useRef(ownSessionId);
  useEffect(() => {
    ownSessionIdRef.current = ownSessionId ?? ownSessionIdRef.current;
  }, [ownSessionId]);
  const movedTo = over !== undefined && isGoneHomeAt(over, isInASession) ? over.movedTo : undefined;
  useEffect(() => {
    if (movedTo === undefined) {
      return;
    }
    const sessionId = ownSessionIdRef.current;
    if (sessionId === undefined) {
      navigation.go({ screen: "home" });
      return;
    }
    goesHomeTakenOver(navigation, sessionId, { device: movedTo });
  }, [movedTo, navigation]);
}

/**
 * Where the session's film stands now, moved on by the clock as usePositionNow moves it, read as the
 * cast ends: the page's own ticker is useWhereItStood's, so the session ticks the page once a second,
 * not twice (the web audit, 2026-12-02).
 */
function standsNow(snapshot: TogetherSnapshot | undefined): ReopenAt | undefined {
  if (snapshot?.group === undefined || snapshot.group.state === "idle") {
    return undefined;
  }
  const nowMonoMs = Math.max(monotonicMs(), snapshot.groupReceivedMonoMs);
  const positionMs = expectedGroupPositionMs(snapshot, nowMonoMs);
  return positionMs === undefined
    ? undefined
    : { positionMs, isPaused: snapshot.group.state === "paused" };
}

/**
 * Tells the person why the core ended the cast castId, where its receiver ended it itself: refused for
 * its version, that casting stopped (D675 §9), the core's end the road the remote hears, its Cast
 * session let go of by then, and the receiver's own word on the Cast channel, sent after it, the
 * second (the device walk of 2026-12-11: no words, no log line); taken by another sender's cast, that
 * another device took receiverName over (D804), at once rather than after the receiver's silence;
 * cast onward by its receiver, that receiverName sent the film on, and it is back here paused (D809);
 * ended as its receiver, a device of the person's, took another film over, that receiverName plays
 * something else now (D875 §7 item 8); its receiver gone silent, or the cast no longer the server's,
 * that the cast to receiverName ended unexpectedly (D875 §16): not one the server lists no more as
 * the page opens ("unlisted"), which may be long over.
 */
export function useTellsWhyItsReceiverEndedIt(
  castId: number,
  over: CastEnd | undefined,
  receiverName: string,
): void {
  const reason = over?.reason;
  useEffect(() => {
    if (reason === "receiverRefusedForVersion") {
      tellsOfCoreVersionStop(castId);
    } else if (reason === "receiverTakenByAnother") {
      noteForTheLog("the core said another device took the cast's receiver over");
      showNotice(i18n.t("cast.over.takenByAnother", { name: receiverName }));
    } else if (reason === "receiverCastOnward") {
      noteForTheLog("the core said the cast's receiver cast the film onward");
      showNotice(i18n.t("cast.over.castOnward", { name: receiverName }));
    } else if (reason === "receiverPlaysOther") {
      noteForTheLog("the core said the cast's receiver took another film over");
      showNotice(i18n.t("cast.over.playsOther", { name: receiverName }));
    } else if (reason === "receiverGone" || reason === "gone") {
      noteForTheLog(`the cast ended with no reason given: ${reason}`);
      showNotice(i18n.t("cast.over.unexpected", { name: receiverName }));
    }
  }, [castId, reason, receiverName]);
}

/**
 * Swaps the target back to the video here, once, as the cast castId ends, however it ends (D555 §5):
 * at the castee's last place, the server's answer to this tab's own Stop first, then where the castee
 * last stood (stoodRef), then where the cast's session stood as it ended, and none known, the film's
 * own start (D549 §3); a receiver refused for its version, from where the core keeps the film
 * (castedFrom); playing on in a Watch Together session. The person alone, it comes back as the
 * castee had it where this tab's Stop ended the cast (D564 §1: the pad's, the panel's or Chrome's own
 * Stop for a Chromecast), playing where it played and paused where it was paused, and paused at every
 * other end. A cast ended before its castee put the film on in its session (holdsNoFilmIn), as
 * Cancel ends a start (D569 §5), stood nowhere there, and the server's answer, the empty session's
 * 0:00 paused, is no place of the film: it comes back where it stood here as it was cast, playing or
 * paused as the person had it (stoodHereOf; the lead's walk, staging, 2026-11-27: Cancel left it
 * black at 0:00). Only this tab's Stop of a film on the castee is a take-back (isTakenBack): any
 * other end may come when no one was watching. A start the browser refuses is the player's, as at any film's start
 * (start-refused.ts).
 */
export function useSwapsBackAtTheEnd(
  castId: number,
  over: CastEnd | undefined,
  ways: {
    readonly stoodRef: RefObject<ReopenAt | undefined>;
    readonly isInASession: boolean;
    readonly playHere: PlaysHereFrom;
    /** The cast's film, where it stood here as it was cast. */
    readonly fileId: number;
    /** Whether the session the castee is commanded in holds no film yet (holdsNoFilmIn). */
    readonly isFilmless: boolean;
  },
): void {
  const { stoodRef } = ways;
  const waysRef = useLatest(ways);
  const hasSwappedRef = useRef(false);
  useEffect(() => {
    void takeEndAnswerOf(castId); // an answer to a Stop asked before this page was shown is not its own
  }, [castId]);
  useEffect(() => {
    if (
      over === undefined ||
      isGoneHomeAt(over, waysRef.current.isInASession) ||
      hasSwappedRef.current
    ) {
      return;
    }
    hasSwappedRef.current = true;
    const isStoppedHere = endAskedOf(castId) === "stopped";
    const answered = takeEndAnswerOf(castId) ?? Promise.resolve(undefined);
    void answered.then((ended) => {
      const { isFilmless, fileId, isInASession } = waysRef.current;
      const from = isFilmless
        ? stoodHereOf(fileId)
        : castedFrom(over, isInASession, ended ?? stoodRef.current ?? over.stood);
      const isPausedAlone = isStoppedHere ? (from?.isPaused ?? true) : true;
      // This tab's Stop of a film the castee played takes it back: its person was watching it there
      // until now, and plays on as a restart in the middle of play (the owner, 2026-12-07, D633).
      // Moved to another device, the film plays on there, not here too (D740 §4; VQ583).
      const isPaused =
        over.movedTo !== undefined || (!waysRef.current.isInASession && isPausedAlone);
      const isTakenBack = isStoppedHere && !isFilmless;
      waysRef.current.playHere(...playedHereAt(from, { isPaused, isTakenBack }));
    });
  }, [castId, over, stoodRef, waysRef]);
}

/**
 * Where a film the castee played comes back from: castee, where it was last known to stand; but the
 * person alone and the cast ended by its receiver saying where its film stood (told, carried by the
 * core with the end), from there, the TV's own place (the device walk of 2026-12-11: from the core's
 * resume rule it came back at 0:00 or seconds behind); and ended by its receiver refused for its
 * version with no place said, its film's place reported to the core first (D675 §9), from where the
 * core keeps it (undefined, where the person left it), not from where the castee likely got to after
 * its connection was lost (useWhereItStood), seconds behind. In a Watch Together session it plays on
 * from where the session stands, as at any end.
 */
function castedFrom(
  over: CastEnd,
  isInASession: boolean,
  castee: ReopenAt | undefined,
): ReopenAt | undefined {
  if (isInASession) {
    return castee;
  }
  if (over.told !== undefined) {
    return over.told;
  }
  return over.reason === "receiverRefusedForVersion" ? undefined : castee;
}

/**
 * The film played here from at, paused there where isPaused, said to be taken back only where it is
 * (isTakenBack), as PlaysHereFrom takes it.
 */
function playedHereAt(
  at: ReopenAt | undefined,
  how: { readonly isPaused: boolean; readonly isTakenBack: boolean },
): Parameters<PlaysHereFrom> {
  const positionMs = at?.positionMs;
  return how.isTakenBack ? [positionMs, how.isPaused, true] : [positionMs, how.isPaused];
}

/** Where this tab played fileId as it was cast, and whether paused there; undefined where unknown. */
function stoodHereOf(fileId: number): ReopenAt | undefined {
  const positionMs = positionPlayedHere(fileId);
  return positionMs === undefined ? undefined : { positionMs, isPaused: isPausedHere(fileId) };
}
