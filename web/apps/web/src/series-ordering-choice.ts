// SPDX-License-Identifier: MPL-2.0

/**
 * A series' two ordering choices as the server keeps them (episode-orderings.md §4): the one a person
 * watches it in, their own (PUT /items/{id}/preferences' episodeOrdering, D159 §1), and the one an
 * admin has its files numbered in, the household's (PUT /items/{id}/files-ordering, D210 §1).
 */

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest } from "./use-request.ts";

/** One ordering choice: why its last change failed, and changing it. */
export interface OrderingChoice {
  /** Why the last change failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Keeps chosen as the series' ordering, then calls onKept once the server took it. */
  readonly choose: (chosen: string, onKept: () => void) => void;
}

/** The ordering the person watches seriesId in, a failure told in describeFailure's words. */
export function useViewingOrderingChoice(
  seriesId: number,
  describeFailure: (cause: unknown) => string,
): OrderingChoice {
  const { api } = useServices();
  const { problem, runRequest } = useRequest(describeFailure);
  return {
    problem,
    choose: (chosen, onKept) => {
      runRequest(async () => {
        throwIfRefused(
          await api.PUT("/items/{id}/preferences", {
            params: { path: { id: seriesId } },
            body: { episodeOrdering: chosen },
          }),
        );
        onKept();
      });
    },
  };
}

/** The ordering seriesId's files are numbered in, a failure told in describeFailure's words. */
export function useFilesOrderingChoice(
  seriesId: number,
  describeFailure: (cause: unknown) => string,
): OrderingChoice {
  const { api } = useServices();
  const { problem, runRequest } = useRequest(describeFailure);
  return {
    problem,
    choose: (chosen, onKept) => {
      runRequest(async () => {
        throwIfRefused(
          await api.PUT("/items/{id}/files-ordering", {
            params: { path: { id: seriesId } },
            body: { filesOrdering: chosen },
          }),
        );
        onKept();
      });
    },
  };
}
