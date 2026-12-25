// SPDX-License-Identifier: MPL-2.0

/**
 * Who is here, decided in this one place: someone signed in; a guest by link, signed in to nothing,
 * who sees none of the app but their session's page and its film (D246 §3); or no one, signed out.
 * The app routes by it (app.tsx) and every component that asks reads it here, so no two parts of the
 * page can disagree on it: a check written by hand, as whether there is a token or a guest by link
 * to play for, fails `who-is-here.test.ts`. What needs the token itself, a request's header or a
 * live connection's, still reads the token (services.ts's useToken).
 */

import { browserStorage } from "./browser-storage.ts";
import type { Route } from "./router.ts";
import { useRoute, useToken } from "./services.ts";
import { useMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";

/** Who is here (the module's comment). */
export type WhoIsHere = "signedIn" | "linkGuest" | "signedOut";

/**
 * Who is here, from the session's token, the route and the membership this browser keeps as a
 * guest: a token is someone signed in; without one, a guest by link on their page (/together), or,
 * kept a membership by this browser, on any page, held to the Play page of the group's film while in
 * the session (D740's slice 8; GuestHeld, P16, D787 §7); else no one.
 */
export function whoIsHereOf(
  token: string | undefined,
  route: Route,
  viewing: Membership | undefined,
): WhoIsHere {
  if (token !== undefined) {
    return "signedIn";
  }
  return route.screen === "together" || viewing !== undefined ? "linkGuest" : "signedOut";
}

/** Who is here (whoIsHereOf), re-rendering as someone signs in or out, or a guest joins or leaves. */
export function useWhoIsHere(): WhoIsHere {
  const token = useToken();
  const route = useRoute();
  const viewing = useMembership(browserStorage, "viewer");
  return whoIsHereOf(token, route, viewing);
}

/**
 * Whether the page holds a sign-in or a guest's membership, whatever its route: what the server shows
 * anything not everyone's to, a poster among them (D818 §2). A guest by link's page (/together) whose
 * membership ended holds neither.
 */
export function isSignedInOrMemberOf(
  token: string | undefined,
  viewing: Membership | undefined,
): boolean {
  return (token ?? viewing) !== undefined;
}

/** Whether the page holds a sign-in or a membership (isSignedInOrMemberOf), as either comes or goes. */
export function useIsSignedInOrMember(): boolean {
  return isSignedInOrMemberOf(useToken(), useMembership(browserStorage, "viewer"));
}
