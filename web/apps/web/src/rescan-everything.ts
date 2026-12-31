// SPDX-License-Identifier: MPL-2.0

/**
 * The Libraries page's Rescan everything (libraries.tsx): every library read again entirely (D392),
 * started on the server (POST /libraries/rescan), discarding what was made of the files where asked
 * (D535 §4, §5), and how the start went.
 */

import { idempotent } from "@orpheum/sdk/idempotent";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { discardQuery } from "./item-rescan.ts";

/** The start of a rescan of everything, and how the last start went. */
export interface RescanEverything {
  /**
   * Starts it, discarding what was made of the files where isDiscarding; onStarted is told how many
   * rescans started.
   */
  readonly rescan: (isDiscarding: boolean, onStarted: (startedCount: number) => void) => void;
  readonly isBusy: boolean;
  /** Why the last start failed, in the words describe gave; undefined while none has. */
  readonly problem: string | undefined;
}

/** Rescan everything's start; describe says why a start failed. */
export function useRescanEverything(describe: (cause: unknown) => string): RescanEverything {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describe);
  const rescan = (isDiscarding: boolean, onStarted: (startedCount: number) => void): void => {
    runRequest(async (idempotencyKey) => {
      const answer = dataOrThrow(
        await api.POST("/libraries/rescan", {
          params: { query: discardQuery(isDiscarding) },
          ...idempotent(idempotencyKey),
        }),
      );
      onStarted(answer.startedCount);
    });
  };
  return { rescan, isBusy, problem };
}
