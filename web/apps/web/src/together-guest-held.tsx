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

import { useEffect, useMemo, type JSX, type ReactNode } from "react";

import { browserStorage } from "./browser-storage.ts";
import { useBrowserBackAnswered } from "./navigation-behaviour.ts";
import { useLinkGuest } from "./play-guest.ts";
import { routeHref, type Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import { useLeaveQuestion, type GuestLeaving } from "./together-leave.tsx";
import { useMembership } from "./together-membership.ts";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";

/** The pages a guest in a session may be on: the Play page of the group's film, and their own. */
function isTheGuestsPage(route: Route): boolean {
  return route.screen === "play" || route.screen === "together";
}

/**
 * The app's pages, held to the guest's own while this browser keeps a guest's membership; drawn as
 * they are with none kept.
 */
export function GuestHeld(props: { readonly children: ReactNode }): ReactNode {
  const viewing = useMembership(browserStorage, "viewer");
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
  const { navigation } = useServices();
  const route = useRoute();
  const isTheirs = isTheGuestsPage(route);
  useEffect(() => {
    if (!isTheirs) {
      navigation.replace({ screen: "together" });
    }
  }, [isTheirs, navigation]);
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
