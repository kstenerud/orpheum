// SPDX-License-Identifier: MPL-2.0

/**
 * An admin's leave for a locked machine to run FFmpeg without its sandbox (D450 §1), given on the
 * server (PUT /nodes/{name}/unconfined).
 */

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest } from "./use-request.ts";

/** The giving of the leave: whether it runs, why it failed, and giving it. */
export interface UnconfinedLeaveGiving {
  readonly isBusy: boolean;
  /** Why the last giving failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Gives the leave, then calls onGiven once the server took it. */
  readonly allow: (onGiven: () => void) => void;
}

/** Giving the node named nodeName its leave, a failure told in describeFailure's words. */
export function useUnconfinedLeaveGiving(
  nodeName: string,
  describeFailure: (cause: unknown) => string,
): UnconfinedLeaveGiving {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    allow: (onGiven) => {
      runRequest(async () => {
        throwIfRefused(
          await api.PUT("/nodes/{name}/unconfined", { params: { path: { name: nodeName } } }),
        );
        onGiven();
      });
    },
  };
}
