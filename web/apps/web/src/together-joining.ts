// SPDX-License-Identifier: MPL-2.0

/**
 * Joining a Watch Together session by its link: asking whether the link would admit its holder now
 * (POST /together/join/check), and the join itself (POST /together/join), which answers the
 * membership.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useEffect, useMemo, useState } from "react";

import { browserStorage } from "./browser-storage.ts";
import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { keepNamedSite } from "./together-storage.ts";

/** What a join sends: the link's secret, the name, the membership held, and leaving another session. */
type JoinAsked = components["schemas"]["JoinTogetherInputBody"];

/** A join's answer: the session, the membership's credential and its locator. */
type Joined = components["schemas"]["JoinTogetherOutputBody"];

/** The requests that join by a link: the same functions while the server's client is. */
export interface JoinRequests {
  /**
   * Whether the link of secret would admit its holder now: false where the server has no such link
   * (404), true otherwise, a failed asking too; and where the server sends a guest who declines.
   */
  readonly checkLink: (secret: string) => Promise<LinkAnswer>;
  /** Joins as asked, with the click's idempotency key; fails with why it was refused. */
  readonly join: (asked: JoinAsked, idempotencyKey: string) => Promise<Joined>;
}

/** Asking of a link and joining by it. */
export function useJoinRequests(): JoinRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      checkLink: async (secret) => {
        try {
          // Keyed as every POST is (D244 §4), though asking twice changes nothing.
          const { data, response } = await api.POST("/together/join/check", {
            body: { secret },
            ...idempotent(newIdempotencyKey()),
          });
          return { isAdmitted: response.status !== 404, website: data?.website };
        } catch {
          return { isAdmitted: true };
        }
      },
      join: async (asked, idempotencyKey) =>
        dataOrThrow(
          await api.POST("/together/join", { body: asked, ...idempotent(idempotencyKey) }),
        ),
    }),
    [api],
  );
}

/** The server's answer of a link: whether it admits, and the project's site where it names one. */
interface LinkAnswer {
  readonly isAdmitted: boolean;
  readonly website?: string | undefined;
}

/** What the server says of a link before its form shows: whether it admits, or "asking" meanwhile. */
export type LinkState = "asking" | "admits" | "refused";

/** A link's state, and where Decline sends its guest. */
export interface LinkRead {
  readonly state: LinkState;
  readonly declinedTo: string;
}

/**
 * Where every dead end sends its person where the server names no project site, until the Orpheum
 * home page is up to send them to (D778 §4, D772 §3).
 */
export const deadEndsDestination = "https://www.google.com";

/**
 * Where a guest's dead end sends them, the one place that is chosen (D780 §6): Decline, and a guest
 * by link's OK as their session ends (together-viewer-outside.tsx). The site the server names
 * (website), where it names one, else deadEndsDestination.
 */
export function deadEndOf(website: string | undefined): string {
  return website === undefined || website === "" ? deadEndsDestination : website;
}

/**
 * Whether the link of secret would admit its holder now, asked before its form shows where it may
 * (isJoinShown): one refused, as a link used already in another browser, says so in the form's place
 * rather than once its person filled the form in (the owner, 2026-10-30: "ideally it should tell
 * them right off the bat"; VQ172(3)). An asking that fails otherwise shows the form, whose Join says
 * what is wrong. Its answer also tells a page older than the server's client so as the form shows, and
 * it reloads before its person types (ReloadWhenOutdated), not after the Join, whose tap the reload
 * loses: an iPhone that opened a new link in a tab of the last build joined, loaded again and asked
 * to Tap to continue (the owner's test, 2026-10-13, navigation=reload joinedHere=false). The same
 * answer names where Decline sends its guest: the project's site, which only the server's suggestion
 * names (D391 §7), or where a build suggests none, a search engine's (D772 §3).
 */
export function useLinkState(secret: string, isJoinShown: boolean): LinkRead {
  const { checkLink } = useJoinRequests();
  const [read, setRead] = useState<{ readonly secret: string } & LinkRead>({
    secret,
    state: "asking",
    declinedTo: deadEndsDestination,
  });
  useEffect(() => {
    if (!isJoinShown) {
      return undefined;
    }
    let isCurrent = true;
    void checkLink(secret).then((answer) => {
      if (isCurrent) {
        // Kept for the session's end, which asks the server nothing (D780 §6).
        keepNamedSite(browserStorage(), answer.website);
        setRead({
          secret,
          state: answer.isAdmitted ? "admits" : "refused",
          declinedTo: deadEndOf(answer.website),
        });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [checkLink, secret, isJoinShown]);
  return read.secret === secret ? read : { state: "asking", declinedTo: deadEndsDestination };
}
