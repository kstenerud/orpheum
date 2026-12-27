// SPDX-License-Identifier: MPL-2.0

/**
 * Taking over the film another device of the person's plays (D872 §3, §4): its own session moved to
 * this device (POST /together/{id}/host-here), which resumes the film where that one stood, on the
 * receiver it played on where this device can reach it. An Orpheum receiver's cast follows by
 * itself (D871 §5); a Google Cast one is cast again in Take over's own press, Chrome's picker opened
 * by it, as a browser opens one only from a press; an AirPlay one is offered again on the Play page
 * (offerCastAgain, D871 §8). Where this device cannot reach the receiver, it warns first, and Play
 * here instead resumes the film on this screen, the other device's cast ended by the move. The
 * device taken from goes home and says so (together-own-let-go.ts). Part of the sheet's code
 * (start-dialog-code.tsx), so the casting code it holds loads with the sheet.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAirPlayHere } from "./airplay-here.ts";
import type { CastFilm } from "./cast.ts";
import { useStartsCasts } from "./cast-starts.ts";
import { useGuestCast } from "./google-cast.ts";
import { idempotent } from "./idempotent.ts";
import { adoptOwnSession, type DevicePlaying } from "./my-playing.ts";
import { dataOrThrow, problemText } from "./problem.ts";
import { resumes, startAt, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import { readHostedElsewhere, type HostedElsewhere } from "./session-store.ts";
import { offerCastAgain } from "./together-cast-back.ts";
import { heldBody, hostsHereNow } from "./together-mine.ts";
import { useRequest } from "./use-request.ts";

type Receiver = components["schemas"]["PlayingReceiverBody"];

/**
 * Where this device resumes a film it takes over: on its own screen (here), the film on its own
 * screen there; on the Orpheum receiver whose cast follows (follows); cast again to the Google Cast
 * or AirPlay receiver it played on; or nowhere it can, the receiver beyond its reach (unreachable).
 */
export type Reach = "here" | "follows" | "googleCast" | "airPlay" | "unreachable";

/**
 * Where this device resumes a film played on receiver as it takes it over (D872 §3, §4): undefined
 * for the other device's own screen; canGoogleCast and canAirPlay, whether this browser makes that
 * kind of cast.
 */
export function reachOf(
  receiver: Receiver | undefined,
  canGoogleCast: boolean,
  canAirPlay: boolean,
): Reach {
  if (receiver === undefined) {
    return "here";
  }
  const isReached = {
    orpheum: receiver.isReachable,
    googleCast: canGoogleCast && receiver.name !== undefined && receiver.name !== "",
    airPlay: canAirPlay,
  }[receiver.kind];
  if (!isReached) {
    return "unreachable";
  }
  return receiver.kind === "orpheum" ? "follows" : receiver.kind;
}

/** Where Take over stands: asked, warned the receiver is beyond reach, or taken and to cast again. */
type TakeOverStep = "asking" | "warned" | "toCastAgain";

/** Take over of one device's film, as its dialog offers it. */
export interface TakingOver {
  readonly reach: Reach;
  readonly step: TakeOverStep;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Take over's press: warns first where the receiver is beyond reach. */
  readonly takeOver: () => void;
  /** Resumes the film on this screen: the warning's Play here instead, or a Google Cast's not made. */
  readonly playHere: () => void;
  /** Opens Chrome's picker again, its first pick cancelled, once the film is this device's. */
  readonly castAgain: () => void;
  /** The warning's Cancel: nothing taken over. */
  readonly cancel: () => void;
}

/**
 * Take over of the film playing plays (D872 §3, §4); onDone is told once the film resumes, on this
 * screen, on a receiver, or picked in Chrome's picker, for the dialog to close.
 */
export function useTakeOver(playing: DevicePlaying, onDone: () => void): TakingOver {
  const { t } = useTranslation();
  const ways = useGuestCast();
  const reach = reachOf(playing.receiver, ways !== undefined, useAirPlayHere() !== undefined);
  const [step, setStep] = useState<TakeOverStep>("asking");
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  // Where the move said the film stood, read as the cast is made, once Chrome's picker has closed.
  const movedAtRef = useRef<number | undefined>(undefined);
  const { castToChromecast } = useStartsCasts(() => filmOf(playing, movedAtRef.current), {
    onAsking: () => undefined,
    onStarting: () => undefined,
    onChromecastPicked: onDone,
  });
  const take = useTake(playing, reach);
  const resume = useResume(onDone);
  const playHere = (): void => {
    runRequest(async (idempotencyKey) => {
      const at = step === "toCastAgain" ? undefined : await take(idempotencyKey);
      resume(playRouteOf(playing, at));
    });
  };
  const takeOver = (): void => {
    if (reach === "unreachable") {
      setStep("warned");
      return;
    }
    if (reach === "googleCast" && ways !== undefined) {
      castToChromecast(ways, false); // first, within the press, for Chrome to open its picker
      runRequest(async (idempotencyKey) => {
        movedAtRef.current = await take(idempotencyKey);
        setStep("toCastAgain");
      });
      return;
    }
    runRequest(async (idempotencyKey) => {
      const at = await take(idempotencyKey);
      resume(
        reach === "follows"
          ? { ...playRouteOf(playing), start: resumes }
          : playRouteOf(playing, at),
      );
    });
  };
  return {
    reach,
    step,
    isBusy,
    problem,
    takeOver,
    playHere,
    castAgain: () => {
      if (ways !== undefined) {
        castToChromecast(ways, false);
      }
    },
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
 * Takes the film playing plays over (POST /together/{id}/host-here): the device's own session moved
 * here and led from now, an AirPlay cast it made offered again on the Play page. One the person hosts
 * as a Watch Together session, noted as hosted elsewhere, is this tab's to host from now, as Host
 * from here makes it (hostsHereNow), bound again by the credential held here (D871 §2). Gives where
 * the film stood at the move, in ms, which it resumes from: the list's position is as it was read.
 */
function useTake(
  playing: DevicePlaying,
  reach: Reach,
): (idempotencyKey: string) => Promise<number | undefined> {
  const { api } = useServices();
  return async (idempotencyKey) => {
    const isHostedElsewhere = isHostedOn(readHostedElsewhere(), playing.sessionId);
    const moved = dataOrThrow(
      await api.POST("/together/{id}/host-here", {
        params: { path: { id: playing.sessionId } },
        body: heldBody(playing.sessionId),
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
    if (reach === "airPlay") {
      offerCastAgain(moved.sessionId, moved.castAgain);
    }
    return moved.positionMs;
  };
}

/** Whether elsewhere notes sessionId as one the person hosts on another device, not a guest's part. */
function isHostedOn(elsewhere: HostedElsewhere | undefined, sessionId: number): boolean {
  return elsewhere?.sessionId === sessionId && elsewhere.isGuest !== true;
}

/**
 * The film playing plays, paused or not, as a cast is sent it: from positionMs, where the move said
 * it stood, else where the list said, which is as it was read.
 */
function filmOf(playing: DevicePlaying, positionMs?: number): CastFilm {
  return {
    fileId: playing.fileId,
    itemId: playing.itemId,
    start: startAt(positionMs ?? playing.positionMs),
    isPaused: !playing.isPlaying,
  };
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
