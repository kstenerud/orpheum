// SPDX-License-Identifier: MPL-2.0

/**
 * A guest's leaving of a Watch Together session (POST /together/leave): the membership ends, and
 * with it every device of it. A session the server no longer has, as after its restart, is over,
 * not a failure.
 */

import type { TogetherEndReason } from "@orpheum/sdk";

import { idempotent } from "./idempotent.ts";
import { ApiProblem, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { membershipHeaders, type Membership } from "./together-storage.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/** Leaving: the request's state, and the action. */
export interface TogetherLeaving extends RequestState {
  /** Ends the membership; then tells onLeft how: left, or gone where the session was. */
  readonly leave: (membership: Membership, onLeft: (reason: TogetherEndReason) => void) => void;
}

/** A guest's leaving of their session, a refusal said in describeFailure's words. */
export function useTogetherLeaving(describeFailure: (cause: unknown) => string): TogetherLeaving {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    leave: (membership, onLeft) => {
      request.runRequest(async (idempotencyKey) => {
        const answer = await api.POST("/together/leave", {
          headers: {
            ...idempotent(idempotencyKey).headers,
            ...membershipHeaders(membership.credential),
          },
        });
        try {
          throwIfRefused(answer);
        } catch (cause: unknown) {
          if (cause instanceof ApiProblem && cause.code === "notFound") {
            onLeft("gone");
            return;
          }
          throw cause;
        }
        onLeft("left");
      });
    },
  };
}
