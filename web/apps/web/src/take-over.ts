// SPDX-License-Identifier: MPL-2.0

/**
 * Taking over the film another device of the person's plays (D872 §3, §4): its own session moved to
 * this device (POST /together/{id}/host-here), which resumes the film where that one stood. A cast
 * the move's answer says followed goes on, sent from this device now: an Orpheum receiver's (D871
 * §5), and a Google Cast device's, whose receiver plays on with no sender (D871 §6, D873 §4). A cast
 * that did not follow ended, and the film plays on this screen, a Google Cast or AirPlay cast offered
 * again beside it on the Play page (offerCastAgain, D871 §8, D873 §2). Where this device can neither
 * take the cast along nor make it again, it warns first, and Play here instead resumes the film on
 * this screen. The device taken from goes home and says so (together-own-let-go.ts). Part of the
 * sheet's code (start-dialog-code.tsx), so the code it holds loads with the sheet.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAirPlayHere } from "./airplay-here.ts";
import { useGuestCast } from "./google-cast.ts";
import { idempotent } from "./idempotent.ts";
import { adoptOwnSession, type DevicePlaying } from "./my-playing.ts";
import { dataOrThrow, problemText } from "./problem.ts";
import { resumes, startAt, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import { readHostedElsewhere, type HostedElsewhere } from "./session-store.ts";
import { useLive } from "./page-live.ts";
import { offerCastAgain } from "./together-cast-back.ts";
import { heldBody, hostsHereNow, moveGuestPartHere, type Move } from "./together-mine.ts";
import { useRequest } from "./use-request.ts";

type Receiver = components["schemas"]["PlayingReceiverBody"];

/**
 * Where this device resumes a film it takes over: on its own screen (here), the film on its own
 * screen there; through the cast that follows it here (follows); on this screen, offered again to the
 * Google Cast or AirPlay receiver it played on; or on this screen only, warned first, the receiver
 * beyond reach (unreachable).
 */
export type Reach = "here" | "follows" | "googleCast" | "airPlay" | "unreachable";

/**
 * Where this device resumes a film played on receiver as it takes it over (D872 §3, §4, D873 §2):
 * undefined for the other device's own screen; canGoogleCast and canAirPlay, whether this browser
 * makes that kind of cast.
 */
export function reachOf(
  receiver: Receiver | undefined,
  canGoogleCast: boolean,
  canAirPlay: boolean,
): Reach {
  if (receiver === undefined) {
    return "here";
  }
  if (receiver.canFollow) {
    return "follows";
  }
  const castAgain: Record<Receiver["kind"], Reach> = {
    orpheum: "unreachable",
    googleCast:
      canGoogleCast && receiver.name !== undefined && receiver.name !== ""
        ? "googleCast"
        : "unreachable",
    airPlay: canAirPlay ? "airPlay" : "unreachable",
  };
  return castAgain[receiver.kind];
}

/** Where Take over stands: asked, or warned the receiver is beyond reach. */
type TakeOverStep = "asking" | "warned";

/**
 * Whose cast goes on where this device and the one taken from both cast (D874 §7): the one taken
 * over (theirs, Take over cast) or this device's (mine, Move to, D875 §4).
 */
type CastKept = "theirs" | "mine";

/**
 * The move a press asks the server for (D875 §4, §20): the cast chosen kept, where one is; else the
 * receiver's cast taken over where it follows here, the film on this screen otherwise.
 */
function moveOfReach(reach: Reach, castKept: CastKept | undefined): Move {
  if (castKept !== undefined) {
    return castKept === "theirs" ? "takeOverCast" : "moveTo";
  }
  return reach === "follows" ? "takeOverCast" : "moveHere";
}

/** Take over of one device's film, as its dialog offers it. */
export interface TakingOver {
  readonly reach: Reach;
  /**
   * The receiver this device casts to, where the device taken from casts too and this one can take
   * its cast over: the dialog offers to go on on either (keep, D874 §4, §7); undefined otherwise.
   */
  readonly ownReceiver: string | undefined;
  /** A press of Continue on either receiver: the film taken over, the cast chosen kept. */
  readonly keep: (kept: CastKept) => void;
  readonly step: TakeOverStep;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Take over's press: warns first where the receiver is beyond reach. */
  readonly takeOver: () => void;
  /** The warning's Play here instead: the film taken over, on this screen. */
  readonly playHere: () => void;
  /** The warning's Cancel: nothing taken over. */
  readonly cancel: () => void;
}

/**
 * Take over of the film playing plays (D872 §3, §4, D873 §2); onDone is told once the film resumes,
 * for the dialog to close.
 */
export function useTakeOver(playing: DevicePlaying, onDone: () => void): TakingOver {
  const { t } = useTranslation();
  const reach = reachOf(
    playing.receiver,
    useGuestCast() !== undefined,
    useAirPlayHere() !== undefined,
  );
  const sending = useLive().sending;
  // a seat's move keeps the casts that follow it as ever, no choice offered (D872 §6)
  const ownReceiver = playing.isSeat ? undefined : sending?.receiverName;
  const [step, setStep] = useState<TakeOverStep>("asking");
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const take = useTake(playing, reach);
  const resume = useResume(onDone);
  const keep = (castKept?: CastKept): void => {
    runRequest(async (idempotencyKey) => {
      const moved = await take(idempotencyKey, castKept);
      resume(
        moved.isCastFollowing || playing.isSeat
          ? { ...playRouteOf(playing), start: resumes }
          : { ...playRouteOf(playing, moved.positionMs), ...pausedIf(moved.isPaused) },
      );
    });
  };
  const playHere = (): void => {
    keep();
  };
  return {
    reach,
    ownReceiver: reach === "here" || reach === "unreachable" ? undefined : ownReceiver,
    keep,
    step,
    isBusy,
    problem,
    takeOver: () => {
      if (reach !== "unreachable") {
        playHere();
      } else if (ownReceiver === undefined) {
        setStep("warned");
      } else {
        keep("mine"); // theirs beyond reach, this device's own cast plays it (D874 §4)
      }
    },
    playHere,
    cancel: () => {
      setStep("asking");
    },
  };
}

/** Resumes a film taken over at route, then tells onDone, for the dialog to close. */
function useResume(onDone: () => void): (route: Route) => void {
  const { navigation } = useServices();
  return (route) => {
    navigation.go(route);
    onDone();
  };
}

/**
 * Takes the film playing plays over (POST /together/{id}/host-here), or a signed-in guest's seat by
 * its move (POST /together/{id}/part-here, D872 §6), naming what the person was shown of it, which the
 * core refuses the move by where it changed (D875 §5): the device's own session moved
 * here and led from now, a cast of it that did not follow offered again on the Play page where this
 * device can make it (D873 §2). One the person hosts
 * as a Watch Together session, noted as hosted elsewhere, is this tab's to host from now, as Host
 * from here makes it (hostsHereNow), bound again by the credential held here (D871 §2). Gives whether
 * a cast of it followed, and where the film stood at the move, in ms, which it resumes from: the
 * list's position is as it was read.
 */
function useTake(
  playing: DevicePlaying,
  reach: Reach,
): (idempotencyKey: string, castKept?: CastKept) => Promise<Moved> {
  const { api } = useServices();
  return async (idempotencyKey, castKept) => {
    const move = moveOfReach(reach, castKept);
    if (playing.isSeat) {
      // a signed-in guest's seat moves as Move here moves it, the session's film playing on (D872 §6)
      await moveGuestPartHere(api, { sessionId: playing.sessionId, move }, idempotencyKey);
      return { isCastFollowing: false, positionMs: undefined, isPaused: false };
    }
    const isHostedElsewhere = isHostedOn(readHostedElsewhere(), playing.sessionId);
    const moved = dataOrThrow(
      await api.POST("/together/{id}/host-here", {
        params: { path: { id: playing.sessionId } },
        body: { ...heldBody(playing.sessionId), move, shown: playing.shown },
        ...idempotent(idempotencyKey),
      }),
    );
    adoptOwnSession({
      sessionId: moved.sessionId,
      membershipCredential: moved.membershipCredential,
    });
    if (isHostedElsewhere) {
      hostsHereNow(moved);
    }
    const isCastFollowing = moved.isCastFollowing === true;
    if (!isCastFollowing && move !== "moveTo" && (reach === "googleCast" || reach === "airPlay")) {
      offerCastAgain(moved.sessionId, moved.castAgain);
    }
    return { isCastFollowing, positionMs: moved.positionMs, isPaused: moved.isPaused === true };
  };
}

/**
 * What a move here says: whether a cast of the film followed, where the film stood, in ms, and
 * whether it stood paused, which this device takes on (D874 §6).
 */
interface Moved {
  readonly isCastFollowing: boolean;
  readonly positionMs: number | undefined;
  readonly isPaused: boolean;
}

/** A Play route's part that has it wait paused at its start, where the film taken over stood paused. */
function pausedIf(isPaused: boolean): { readonly isPaused?: true } {
  return isPaused ? { isPaused: true } : {};
}

/** Whether elsewhere notes sessionId as one the person hosts on another device, not a guest's part. */
function isHostedOn(elsewhere: HostedElsewhere | undefined, sessionId: number): boolean {
  return elsewhere?.sessionId === sessionId && elsewhere.isGuest !== true;
}

/**
 * The Play page of the film playing plays, from where it stands: at positionMs, where the move said
 * it stood, else where the list said.
 */
function playRouteOf(
  playing: DevicePlaying,
  positionMs?: number,
): Extract<Route, { screen: "play" }> {
  return {
    screen: "play",
    fileId: playing.fileId,
    itemId: playing.itemId,
    start: startAt(positionMs ?? playing.positionMs),
  };
}
