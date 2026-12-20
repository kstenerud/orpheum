// SPDX-License-Identifier: MPL-2.0

/**
 * A person's marks by hand (D370 §4): a film, episode or other video, a whole series (PUT and DELETE
 * /items/{id}/watched, D425 §8) or one season (/items/{id}/groups/{group}/watched) marked watched or
 * unwatched, and the marks put back as they stood before, its Undo (PUT /me/watched).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";

/** A title's watched mark as it stood before a mark by hand, which Undo puts back (D370 §4). */
export type WatchedState = components["schemas"]["WatchedStateBody"];

/**
 * What a person marks by hand on a page (D370 §4): one film, episode or other video; a whole series,
 * every episode it has now in the ordering they watch it in; or one season of it. A series' or a
 * season's name says, to a screen reader, what its button marks.
 */
export type WatchedTarget =
  | { readonly kind: "title"; readonly id: number }
  | { readonly kind: "series"; readonly id: number; readonly name: string }
  | {
      readonly kind: "season";
      readonly id: number;
      readonly season: number;
      readonly name: string;
    };

/** Marking by hand and its Undo; each fails with why the server refused it. */
export interface WatchedRequests {
  /** Marks target watched, or unwatched, and returns each title's mark as it stood before. */
  readonly markWatched: (
    target: WatchedTarget,
    isWatched: boolean,
  ) => Promise<readonly WatchedState[]>;
  /** Puts marks back as a mark by hand's answer gave them. */
  readonly restoreWatched: (states: readonly WatchedState[]) => Promise<void>;
}

/** The requests of a mark by hand, the same functions while the server's client is. */
export function useWatchedRequests(): WatchedRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      markWatched: async (target, isWatched) => {
        switch (target.kind) {
          case "title":
          case "series": {
            // One route marks an item of either kind (D425 §8).
            const options = { params: { path: { id: target.id } } };
            const answer = isWatched
              ? await api.PUT("/items/{id}/watched", options)
              : await api.DELETE("/items/{id}/watched", options);
            return dataOrThrow(answer).previous ?? [];
          }
          case "season": {
            const options = { params: { path: { id: target.id, group: target.season } } };
            const answer = isWatched
              ? await api.PUT("/items/{id}/groups/{group}/watched", options)
              : await api.DELETE("/items/{id}/groups/{group}/watched", options);
            return dataOrThrow(answer).previous ?? [];
          }
        }
      },
      restoreWatched: async (states) => {
        throwIfRefused(await api.PUT("/me/watched", { body: { states: [...states] } }));
      },
    }),
    [api],
  );
}
