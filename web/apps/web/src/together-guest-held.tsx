// SPDX-License-Identifier: MPL-2.0

/**
 * A Watch Together guest, signed in or by link, held on their Play page while in the session (P16,
 * D787 §7), in this one place in the routing and no page's own: another of the app's pages, opened by
 * its address or in a second tab, goes to the group's film (the guest's page, /together, which moves
 * to its Play page), and the browser's own Back, a phone's among them, asks P18's question, whose
 * Keep watching stays. Closing the window asks nothing. Only what D787 §7 lists lets go, each by
 * forgetting the membership this browser keeps: the guest's confirmed leaving (‹, the pop-up's Leave,
 * Back), the host's end or removal, a sign-in ended elsewhere (app.tsx), a membership gone stale.
 */

import type { JSX, ReactNode } from "react";

import { useBrowserBackAnswered } from "./navigation-behaviour.ts";
import { routeHref } from "./router.ts";
import { useHeldToTheGuestsPage } from "./together-guest-hold.ts";
import { useLeaveQuestion } from "./together-leave.tsx";
import { useViewerMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";
import { useGuestsLeaving } from "./together-guest-held-hooks.ts";
import { PlayLeavingContext } from "./play-upward.ts";

/**
 * The app's pages, held to the guest's own while this browser keeps a guest's membership; drawn as
 * they are with none kept.
 */
export function GuestHeld(props: { readonly children: ReactNode }): ReactNode {
  const viewing = useViewerMembership();
  return viewing === undefined ? (
    props.children
  ) : (
    <HeldOnTheirPage membership={viewing}>{props.children}</HeldOnTheirPage>
  );
}

/** A guest's pages: another goes to their own, drawn meanwhile as nothing; Back asks first. */
function HeldOnTheirPage(props: {
  readonly membership: Membership;
  readonly children: ReactNode;
}): JSX.Element {
  const { route, isTheirs } = useHeldToTheGuestsPage();
  const { ask, question } = useLeaveQuestion(useGuestsLeaving(props.membership));
  // Laid again at each page, as a move to the next of the group's films lets every hold go.
  useBrowserBackAnswered(ask, routeHref(route));
  return (
    <>
      {isTheirs ? props.children : null}
      {question}
    </>
  );
}

/** Gives children the guest's leaving (PlayLeavingContext), where this browser keeps their membership. */
export function GuestsWayOut(props: { readonly children: ReactNode }): ReactNode {
  const membership = useViewerMembership();
  return membership === undefined ? (
    props.children
  ) : (
    <LeavingGiven membership={membership}>{props.children}</LeavingGiven>
  );
}

function LeavingGiven(props: {
  readonly membership: Membership;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <PlayLeavingContext value={useGuestsLeaving(props.membership)}>
      {props.children}
    </PlayLeavingContext>
  );
}
