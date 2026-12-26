// SPDX-License-Identifier: MPL-2.0

import { useStartsCasts } from "./cast-starts.ts";
import { useGuestCast } from "./google-cast.ts";
import { takeBackCast } from "./together-cast-back.ts";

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
