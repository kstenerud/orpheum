// SPDX-License-Identifier: MPL-2.0

/**
 * An admin's confirming of an item's match as it stands (POST /items/{id}/confirm-match), the
 * "Identified correctly" dialog's one request: sent once a click, however often (D244 §4).
 */

import { idempotent } from "@orpheum/sdk/idempotent";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

/** The confirming: whether it runs, why it failed, and sending it. */
export interface MatchConfirming {
  readonly isBusy: boolean;
  /** Why the last confirming failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Confirms the item's match, then calls onConfirmed once the server took it. */
  readonly confirm: (onConfirmed: () => void) => void;
}

/** Confirming itemId's match, a failure told in describeFailure's words. */
export function useMatchConfirming(
  itemId: number,
  describeFailure: (cause: unknown) => string,
): MatchConfirming {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    confirm: (onConfirmed) => {
      runRequest(async (idempotencyKey) => {
        throwIfRefused(
          await api.POST("/items/{id}/confirm-match", {
            params: { path: { id: itemId } },
            ...idempotent(idempotencyKey),
          }),
        );
        onConfirmed();
      });
    },
  };
}
