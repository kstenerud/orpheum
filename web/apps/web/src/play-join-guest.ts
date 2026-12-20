// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { useCallback, useMemo, useRef } from "react";

import type { LinkGuest } from "./play-guest.ts";
import { useServices } from "./services.ts";
import type { SessionEndWays } from "./together-session-end.ts";
import type { KeptVideo } from "./together-tap.ts";

// The guest by link a guest's way in (play-join.tsx's GuestsWayIn) holds for the Play page of their
// group's film, apart from the context the Play page reads it by (play-guest.ts), which every page
// with the session's news over the film carries.

/**
 * What the Play page of a guest by link's film has of the page around it (LinkGuest), held there
 * (play-join.tsx's GuestsWayIn): ended on the Play page, the address comes back to the guest's page
 * (/together) first, so the page that says why is theirs, the app keeping it as the membership is
 * forgotten; and the action standing as their page came is the first asked, kept.
 */
export function useHeldLinkGuest(
  kept: KeptVideo,
  hasJoinedHere: boolean,
  over: SessionEndWays,
): LinkGuest {
  const { navigation } = useServices();
  const { end } = over;
  const onOver = useCallback(
    (reason: TogetherEndReason) => {
      if (navigation.route().screen !== "together") {
        navigation.replace({ screen: "together" });
      }
      end(reason);
    },
    [navigation, end],
  );
  const actionSeqCameRef = useRef<number | undefined>(undefined);
  const actionSeqAsCame = useCallback((seq: number) => (actionSeqCameRef.current ??= seq), []);
  return useMemo(
    () => ({ kept, hasJoinedHere, onOver, actionSeqAsCame }),
    [kept, hasJoinedHere, onOver, actionSeqAsCame],
  );
}
