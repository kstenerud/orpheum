// SPDX-License-Identifier: MPL-2.0

/**
 * Joining a Watch Together session by its link: asking whether the link would admit its holder now
 * (POST /together/join/check), and the join itself (POST /together/join), which answers the
 * membership.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useEffect, useMemo, useState } from "react";

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";

/** What a join sends: the link's secret, the name, the membership held, and leaving another session. */
type JoinAsked = components["schemas"]["JoinTogetherInputBody"];

/** A join's answer: the session, the membership's credential and its locator. */
type Joined = components["schemas"]["JoinTogetherOutputBody"];

/** The requests that join by a link: the same functions while the server's client is. */
export interface JoinRequests {
  /**
   * Whether the link of secret would admit its holder now: false where the server has no such link
   * (404), true otherwise, a failed asking too.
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
          const { response } = await api.POST("/together/join/check", {
            body: { secret },
            ...idempotent(newIdempotencyKey()),
          });
          return { isAdmitted: response.status !== 404 };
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

/** The server's answer of a link: whether it admits. */
interface LinkAnswer {
  readonly isAdmitted: boolean;
}

/** What the server says of a link before its form shows: whether it admits, or "asking" meanwhile. */
export type LinkState = "asking" | "admits" | "refused";

/** A link's state. */
export interface LinkRead {
  readonly state: LinkState;
}

/**
 * Whether the link of secret would admit its holder now, asked before its form shows where it may
 * (isJoinShown): one refused, as a link used already in another browser, says so in the form's place
 * rather than once its person filled the form in (the owner, 2026-10-30: "ideally it should tell
 * them right off the bat"; VQ172(3)). An asking that fails otherwise shows the form, whose Join says
 * what is wrong. Its answer also tells a page older than the server's client so as the form shows, and
 * it reloads before its person types (ReloadWhenOutdated), not after the Join, whose tap the reload
 * loses: an iPhone that opened a new link in a tab of the last build joined, loaded again and asked
 * to Tap to continue (the owner's test, 2026-10-13, navigation=reload joinedHere=false). Where
 * Decline sends its guest is the page's dead end's (dead-end.tsx), named once at the start (D807).
 */
export function useLinkState(secret: string, isJoinShown: boolean): LinkRead {
  const { checkLink } = useJoinRequests();
  const [read, setRead] = useState<{ readonly secret: string } & LinkRead>({
    secret,
    state: "asking",
  });
  useEffect(() => {
    if (!isJoinShown) {
      return undefined;
    }
    let isCurrent = true;
    void checkLink(secret).then((answer) => {
      if (isCurrent) {
        setRead({ secret, state: answer.isAdmitted ? "admits" : "refused" });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [checkLink, secret, isJoinShown]);
  return read.secret === secret ? read : { state: "asking" };
}
