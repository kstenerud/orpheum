// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-guest-held.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useMemo } from "react";
import { useLinkGuest } from "./play-guest.ts";
import type { GuestLeaving } from "./together-leaving.ts";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";

/**
 * A guest's leaving, by the bar's ‹, the browser's Back or the pop-up's Leave (P17, P18): ended where
 * the pop-up's Leave ends it, a guest by link's page told (useLinkGuest's onOver), a signed-in guest
 * told in the shell.
 */
export function useGuestsLeaving(membership: Membership): GuestLeaving {
  const linkGuest = useLinkGuest();
  const { over } = useSessionEnd(true, undefined);
  const onLeft = linkGuest?.onOver ?? over.end;
  return useMemo(() => ({ membership, onLeft }), [membership, onLeft]);
}
