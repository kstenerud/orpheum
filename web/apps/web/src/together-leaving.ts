// SPDX-License-Identifier: MPL-2.0

/**
 * A guest's leaving of a Watch Together session (POST /together/leave): the membership ends, and
 * with it every device of it. A session the server no longer has, as after its restart, is over,
 * not a failure. The film playing under the membership reports where it stands first, and sends
 * nothing after under a membership spent (FilmUnderTheMembership).
 */

import type { Api } from "@orpheum/sdk/client";
import type { TogetherEndReason } from "@orpheum/sdk/together";
import { use } from "react";

import { idempotent } from "@orpheum/sdk/idempotent";
import { ApiProblem, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { FilmUnderTheMembershipContext } from "./together-film-membership.ts";
import { membershipHeaders, type Membership } from "./together-storage.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/** A guest's way out: their membership, and what their page does once it has ended (how, by reason). */
export interface GuestLeaving {
  readonly membership: Membership;
  readonly onLeft: (reason: TogetherEndReason) => void;
}

/** Leaving: the request's state, and the action. */
export interface TogetherLeaving extends RequestState {
  /** Ends the membership; then tells onLeft how: left, or gone where the session was. */
  readonly leave: (membership: Membership, onLeft: (reason: TogetherEndReason) => void) => void;
}

/** A guest's leaving of their session, a refusal said in describeFailure's words. */
export function useTogetherLeaving(describeFailure: (cause: unknown) => string): TogetherLeaving {
  const { api } = useServices();
  const film = use(FilmUnderTheMembershipContext);
  const request = useRequest(describeFailure);
  return {
    ...request,
    leave: (membership, onLeft) => {
      request.runRequest(async (idempotencyKey) => {
        const release = (await film?.beforeLeave()) ?? (() => undefined);
        let reason: TogetherEndReason;
        try {
          reason = await leftFor(api, membership, idempotencyKey);
        } catch (cause: unknown) {
          release(); // the membership outlived it: the film reports on
          throw cause;
        }
        onLeft(reason);
      });
    },
  };
}

/** Ends membership by POST /together/leave: left, or gone where the server no longer has the session. */
async function leftFor(
  api: Api,
  membership: Membership,
  idempotencyKey: string,
): Promise<TogetherEndReason> {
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
      return "gone";
    }
    throw cause;
  }
  return "left";
}
