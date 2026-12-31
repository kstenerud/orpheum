// SPDX-License-Identifier: MPL-2.0

/**
 * An admin's rescan of one video page's item, a film, a series, an episode or an other video
 * (POST /items/{id}/rescan, D535 §3, §5): asked of the server, which starts it or answers the one
 * already running.
 */

import type { paths } from "@orpheum/sdk/gen/api";

import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";

/** A rescan's query, the same on each of the three rescans (D535 §6). */
export type ItemRescanQuery = NonNullable<
  paths["/items/{id}/rescan"]["post"]["parameters"]["query"]
>;

/** Asks itemId's rescan with query; settles once it started, fails with why it could not. */
export type StartItemRescan = (itemId: number, query: ItemRescanQuery) => Promise<void>;

/** Starting an item's rescan. */
export function useItemRescan(): StartItemRescan {
  const { api } = useServices();
  return async (itemId, query) => {
    dataOrThrow(
      await api.POST("/items/{id}/rescan", {
        params: { path: { id: itemId }, query },
        ...idempotent(newIdempotencyKey()),
      }),
    );
  };
}

/** A rescan request's query: discard, when the question's box was ticked (D535 §6). */
export function discardQuery(isDiscarding: boolean): ItemRescanQuery {
  return isDiscarding ? { discard: true } : {};
}
