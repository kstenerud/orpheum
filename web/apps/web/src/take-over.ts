// SPDX-License-Identifier: MPL-2.0

/**
 * Taking over the film another device of the person's plays (D872 §3, §4): its own session moved to
 * this device (POST /together/{id}/host-here), which resumes the film where that one stood. A cast
 * the move's answer says followed goes on, sent from this device now: an Orpheum receiver's (D871
 * §5), and a Google Cast device's, whose receiver plays on with no sender (D871 §6, D873 §4). A cast
 * that did not follow ended, and the film plays on this screen, a Google Cast or AirPlay cast offered
 * again beside it on the Play page (offerCastAgain, D871 §8, D873 §2). Each press names its move
 * (D875; plans/local-devices.md §3, §4). The device taken from goes home and says so (together-own-let-go.ts). Part of the
 * sheet's code (start-dialog-code.tsx), so the code it holds loads with the sheet.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useTranslation } from "react-i18next";

import { useAirPlayHere } from "./airplay-here.ts";
import { useGuestCast } from "./google-cast.ts";
import { idempotent } from "@orpheum/sdk/idempotent";
import { adoptOwnSession, type DevicePlaying } from "./my-playing.ts";
import { dataOrThrow, problemText } from "./problem.ts";
import { resumes, startAt, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import { readHostedElsewhere, type HostedElsewhere } from "./session-store.ts";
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

/**
 * A move of one device's film here, as Local devices' buttons and Take back press it (D875; plans/
 * local-devices.md §4): isBusy while asked for, its failure said in problem.
 */
export interface Moving {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Asks for move: Take over cast, Move here, or Move to this device's receiver. */
  readonly move: (move: Move) => void;
}

/**
 * Moves the film playing plays, where it has one (D872 §3, §4, D873 §2, D875 §4); onDone is told once the film resumes,
 * for the dialog to close. It asks nothing: the press asked first where another film stops (§5).
 */
export function useMove(playing: DevicePlaying | undefined, onDone: () => void): Moving {
  const { t } = useTranslation();
  const reach = reachOf(
    playing?.receiver,
    useGuestCast() !== undefined,
    useAirPlayHere() !== undefined,
  );
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const take = useTake(reach);
  const resume = useResume(onDone);
  const move = (asked: Move): void => {
    if (playing === undefined) {
      return; // nothing to move: the device closed its film
    }
    runRequest(async (idempotencyKey) => {
      const moved = await take(playing, { idempotencyKey, move: asked });
      resume(
        moved.isCastFollowing || playing.isSeat
          ? { ...playRouteOf(playing), start: resumes }
          : { ...playRouteOf(playing, moved.positionMs), ...pausedIf(moved.isPaused) },
      );
    });
  };
  return { isBusy, problem, move };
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
  reach: Reach,
): (
  playing: DevicePlaying,
  asked: { readonly idempotencyKey: string; readonly move: Move },
) => Promise<Moved> {
  const { api } = useServices();
  return async (playing, { idempotencyKey, move }) => {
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
