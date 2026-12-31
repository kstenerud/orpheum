// SPDX-License-Identifier: MPL-2.0

/** Retiring a file of a title (POST /files/{id}/retire), one request at a time. */

import { idempotent } from "@orpheum/sdk/idempotent";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

/** A file's retiring: whether it runs, why it failed, and asking it. */
export interface FileRetiring {
  readonly isBusy: boolean;
  /** Why the last retiring failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Retires the file fileId, then calls onSettled whether or not it was refused. */
  readonly retire: (fileId: number, onSettled: () => void) => void;
}

/** Retiring a title's files, a failure told in describeFailure's words. */
export function useFileRetiring(describeFailure: (cause: unknown) => string): FileRetiring {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    retire: (fileId, onSettled) => {
      runRequest(async (idempotencyKey) => {
        try {
          throwIfRefused(
            await api.POST("/files/{id}/retire", {
              params: { path: { id: fileId } },
              ...idempotent(idempotencyKey),
            }),
          );
        } finally {
          onSettled();
        }
      });
    },
  };
}
