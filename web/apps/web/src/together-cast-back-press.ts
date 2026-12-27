// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { useStartsCasts } from "./cast-starts.ts";
import { useGuestCast } from "./google-cast.ts";
import { useSessionOutput } from "./session-store.ts";
import {
  forgetCastTakenFrom,
  takeBackCast,
  useGoogleCastToCastAgain,
} from "./together-cast-back.ts";

/**
 * What Take back of sessionId does within its press beside moving the session back (D867 §14): a
 * Google Cast cast the move away ended is cast again, Chrome's picker opened by this press, as a
 * browser opens one only from a press (startsCastsToChromecast); the group's film played, as Cast's
 * menu plays it over the group's Play page. An AirPlay one is offered again after (takeBackCast).
 * onPicked is told at the pick in the picker, as Cast's menu is.
 */
export function useCastsBackOnTakeBack(onPicked: () => void): (sessionId: number) => void {
  const ways = useGuestCast();
  const { castToChromecast } = useStartsCasts(() => undefined, {
    onAsking: () => undefined,
    onStarting: () => undefined,
    onChromecastPicked: onPicked,
  });
  return (sessionId) => {
    if (takeBackCast(sessionId) !== undefined && ways !== undefined) {
      castToChromecast(ways, false);
    }
  };
}

/**
 * The Google Cast cast a move here ended on the device it moved from, offered again (D871 §8): its
 * receiver's name, and the press that casts again, Chrome's picker opened by it, as a browser opens
 * one only from a press. Undefined where none waits, where this browser casts to no Google Cast
 * device (useGuestCast: Firefox, Safari), and once it casts to one, by the offer or the person's own
 * press, which forgets it. onPicked is told at the pick in the picker, as Cast's menu is.
 */
export function useGoogleCastBack(
  onPicked: () => void,
): { readonly receiverName: string; readonly castAgain: () => void } | undefined {
  const receiverName = useGoogleCastToCastAgain();
  const ways = useGuestCast();
  const { where } = useSessionOutput();
  const isCasting = where.kind === "another" && where.cast.isGuestReceiver;
  const { castToChromecast } = useStartsCasts(() => undefined, {
    onAsking: () => undefined,
    onStarting: () => undefined,
    onChromecastPicked: onPicked,
  });
  const isOffered = receiverName !== undefined;
  useEffect(() => {
    if (isOffered && isCasting) {
      forgetCastTakenFrom();
    }
  }, [isOffered, isCasting]);
  if (receiverName === undefined || ways === undefined || isCasting) {
    return undefined;
  }
  return {
    receiverName,
    castAgain: () => {
      castToChromecast(ways, false);
    },
  };
}
