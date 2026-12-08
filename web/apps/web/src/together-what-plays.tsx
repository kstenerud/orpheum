// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";

import { useToken } from "./services.tsx";
import { useToldWhatPlays, type GroupPlays } from "./together-group-plays.ts";
import type { Membership } from "./together-storage.ts";
import { useTogether } from "./use-together.ts";
import { useGuestSession, useHasGuestSessionHolder } from "./together-voice-hold.ts";

/**
 * Asks a signed-in guest's session what it plays; one that has not said within groupKnownWithinMs is
 * taken to play nothing; a session over, ended or no longer there, ends for the guest
 * (useSessionEnd): home, told why. Under a GuestSessionHolder, as every signed-in page is, it asks
 * the session the holder holds, claimed for the while, so the page that shows the group's film
 * next goes on in the same connection: asked by a panel of its own, opened and closed, each page of
 * the join's way had the host see the guest join, leave and join again, and their voice connect and
 * go (found 2026-12-04). With no holder above, it asks by a panel of its own, which plays nothing.
 */
export function AsksWhatPlays(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): JSX.Element {
  return useHasGuestSessionHolder() ? (
    <AsksTheHeldSession {...props} />
  ) : (
    <AsksByAPanel {...props} />
  );
}

/** AsksWhatPlays, of the session the holder above holds for it. */
function AsksTheHeldSession(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): null {
  // Claimed before its tap: the voice waits for the page that shows the film, which has it.
  const held = useGuestSession(props.membership, false);
  useToldWhatPlays(held?.snapshot, props.onAnswered);
  return null;
}

/** AsksWhatPlays, by a panel of the session's own, which plays nothing and goes once told. */
function AsksByAPanel(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): null {
  const { snapshot } = useTogether({
    credential: props.membership.credential,
    sessionToken: useToken(),
    role: "panel",
  });
  useToldWhatPlays(snapshot, props.onAnswered);
  return null;
}
