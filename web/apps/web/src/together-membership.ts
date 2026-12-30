// SPDX-License-Identifier: MPL-2.0

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { useServices } from "./services.ts";
import { companyOf, readLinks, type Company } from "./session-company.ts";
import { subscribeToTogether, useSessionState, type SessionState } from "./session-store.ts";
import {
  membershipText,
  readMembership,
  subscribeToMemberships,
  type Membership,
  type MembershipRole,
} from "./together-storage.ts";

/**
 * The membership kept in storage for role, re-rendering as one is kept or forgotten anywhere in the
 * tab: had back from the server after the page drew (D267 §2), or started, ended or left here.
 */
export function useMembership(
  storage: () => StringStorage,
  role: MembershipRole,
): Membership | undefined {
  const text = useSyncExternalStore(
    subscribeToMemberships,
    () => membershipText(storage(), role),
    () => membershipText(storage(), role),
  );
  // Read again only when the stored text changes, so the membership is one object while it lasts.
  return useMemo(
    () => (text === null ? undefined : readMembership(storage(), role)),
    [text, role, storage],
  );
}

/**
 * The membership this browser keeps as a guest (the viewer's), in the services' storage, re-rendering
 * as one is kept or forgotten anywhere in the tab (useMembership).
 */
export function useViewerMembership(): Membership | undefined {
  const { storage } = useServices();
  const storageHere = useCallback(() => storage, [storage]);
  return useMembership(storageHere, "viewer");
}

/**
 * The session this page is in, as the store holds it (useSessionState): the one this tab hosts, or
 * the one this browser is a guest in; undefined in none, or until the store is fed.
 */
export function useSessionHere(): SessionState | undefined {
  return useSessionState(useCredentialHere());
}

/**
 * The credential of the membership this page is in a session by: the one this tab hosts, or the one
 * this browser is a guest in; undefined in none.
 */
export function useCredentialHere(): string | undefined {
  const hosting = useMembership(tabStorage, "host");
  const viewing = useViewerMembership();
  return (hosting ?? viewing)?.credential;
}

/**
 * Who this tab's person watches with (companyOf): from the session this tab hosts, or the one this
 * browser is a guest in, as the store holds it, with the host's links.
 */
export function useCompany(): Company {
  const hosting = useMembership(tabStorage, "host");
  const viewing = useViewerMembership();
  const state = useSessionState((hosting ?? viewing)?.credential);
  const readHostedLinks = (): ReturnType<typeof readLinks> => readLinks(hosting?.sessionId);
  const links = useSyncExternalStore(subscribeToTogether, readHostedLinks, readHostedLinks);
  return useMemo(
    () => companyOf({ hosting, viewing, state, links }),
    [hosting, viewing, state, links],
  );
}
