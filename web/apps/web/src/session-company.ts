// SPDX-License-Identifier: MPL-2.0

/**
 * Who the tab's person watches with, the session store's company (the state model, D752): alone,
 * hosting with the people joined and those invited, or a guest with the host. The host's links are
 * held here, beside the store (session-store.ts), whose word of a change they share.
 */

import { resetOnEachTestMount } from "./screen-code-load.ts";
import { tellTogetherChanged, type SessionPerson, type SessionState } from "./session-store.ts";

/** A link the host made that no one has joined by yet: who it is for and their place in the join order. */
export interface Invitation {
  readonly linkId: number;
  /** The host's note of who it is for. */
  readonly note: string;
  /** The place whoever joins by it takes (D742 §2): their colour, before they join. */
  readonly joinOrder: number;
}

/** A link as the session's details or a link made say it: used once usedByMemberId is set. */
export interface LinkWord {
  readonly id: number;
  readonly hostNote: string;
  readonly joinOrder: number;
  readonly usedByMemberId?: number | undefined;
}

/** Who the tab's person watches with (the state model's company, D752). */
export type Company =
  | { readonly kind: "alone" }
  /**
   * Hosting a session: everyone in it, in join order, this tab's person among them once welcomed
   * (isYou), and the people invited who have not joined yet, each by the link made for them.
   */
  | {
      readonly kind: "hosting";
      readonly people: readonly SessionPerson[];
      readonly invited: readonly Invitation[];
    }
  /** A guest in another's session: its host, once the roster names them. */
  | { readonly kind: "guest"; readonly host: SessionPerson | undefined };

/**
 * The company of a tab that hosts the session of hosting, or is a guest in that of viewing, its state
 * as the store holds it (state) and the host's links (links): hosting from the first link made, the
 * person it is for shown invited at once (R32), and joined as the roster names someone in their place
 * in the join order, before the details say the link was used; alone with neither membership.
 */
export function companyOf(memberships: {
  readonly hosting: { readonly credential: string } | undefined;
  readonly viewing: { readonly credential: string } | undefined;
  readonly state: SessionState | undefined;
  readonly links: readonly LinkWord[] | undefined;
}): Company {
  const { hosting, viewing, state } = memberships;
  if (hosting !== undefined) {
    const people = state?.people ?? [];
    const placesTaken = new Set(people.map((person) => person.joinOrder));
    return {
      kind: "hosting",
      people,
      invited: (memberships.links ?? [])
        .filter((link) => link.usedByMemberId === undefined && !placesTaken.has(link.joinOrder))
        .map((link) => ({ linkId: link.id, note: link.hostNote, joinOrder: link.joinOrder })),
    };
  }
  return viewing === undefined ? { kind: "alone" } : { kind: "guest", host: state?.host };
}

/** The links of each session this tab hosts, by its id, as last said. */
const linksOf = new Map<number, readonly LinkWord[]>();

/**
 * Notes the links of session sessionId as its details say them, every one, used or not: what a read of
 * the details answers.
 */
export function noteLinks(sessionId: number, links: readonly LinkWord[]): void {
  if (linksOf.get(sessionId) === links) {
    return;
  }
  linksOf.set(sessionId, links);
  tellTogetherChanged();
}

/** Notes a link just made for session sessionId, so the person it is for is shown at once. */
export function noteLinkMade(sessionId: number, link: LinkWord): void {
  const others = (linksOf.get(sessionId) ?? []).filter((each) => each.id !== link.id);
  linksOf.set(sessionId, [...others, link]);
  tellTogetherChanged();
}

/** The links of session sessionId as last said; undefined before any was. */
export function readLinks(sessionId: number | undefined): readonly LinkWord[] | undefined {
  return sessionId === undefined ? undefined : linksOf.get(sessionId);
}

resetOnEachTestMount(() => {
  linksOf.clear();
});
