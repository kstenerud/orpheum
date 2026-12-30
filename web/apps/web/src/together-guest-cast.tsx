// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useMemo, type JSX, type ReactNode } from "react";

import { LinkGuestsCastContext } from "./play-guest.ts";
import type { Membership } from "./together-storage.ts";
import { useHeldGuestSession } from "./together-voice-hold.ts";
import { useGuestsCast } from "./together-guest-cast-hooks.ts";

/**
 * A guest by link's cast, held around their page and the bar beside it (play-join.tsx's GuestsWayIn),
 * so the stage that says the film plays on a Chromecast (play-group.tsx) and the sheet's Playing on,
 * which starts and stops it, read the one cast, with the session it is cast in (LinkGuestsCast).
 */
export function LinkGuestsCastHolder(props: {
  readonly membership: Membership;
  readonly children: ReactNode;
}): JSX.Element {
  const cast = useGuestsCast(props.membership, true);
  const snapshot = useHeldGuestSession(props.membership)?.snapshot;
  const held = useMemo(() => ({ cast, snapshot }), [cast, snapshot]);
  return <LinkGuestsCastContext value={held}>{props.children}</LinkGuestsCastContext>;
}
