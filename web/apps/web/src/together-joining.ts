// SPDX-License-Identifier: MPL-2.0

/**
 * Joining a Watch Together session by its link: asking whether the link would admit its holder now
 * (POST /together/join/check), and the join itself (POST /together/join), which answers the
 * membership.
 */

import type { components } from "@orpheum/sdk";
import { useMemo } from "react";

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.tsx";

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
  readonly isLinkAdmitting: (secret: string) => Promise<boolean>;
  /** Joins as asked, with the click's idempotency key; fails with why it was refused. */
  readonly join: (asked: JoinAsked, idempotencyKey: string) => Promise<Joined>;
}

/** Asking of a link and joining by it. */
export function useJoinRequests(): JoinRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      isLinkAdmitting: async (secret) => {
        try {
          // Keyed as every POST is (D244 §4), though asking twice changes nothing.
          const { response } = await api.POST("/together/join/check", {
            body: { secret },
            ...idempotent(newIdempotencyKey()),
          });
          return response.status !== 404;
        } catch {
          return true;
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
