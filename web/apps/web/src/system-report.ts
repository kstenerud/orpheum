// SPDX-License-Identifier: MPL-2.0

/**
 * This machine's reads and its retiring of a machine (D225): the report (GET /system), read again
 * on the background's changes; and a node retired (POST /nodes/{name}/retire).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";

type Report = components["schemas"]["SystemOutputBody"];

/** The report, and reading it again. */
export interface SystemPageRead {
  readonly report: Resource<Report>;
  readonly reload: () => void;
}

/** The report This machine and Diagnostics show. */
export function useSystemReportRead(): SystemPageRead {
  const { api } = useServices();
  const [report, reload] = useResource(
    "system",
    async () => dataOrThrow(await api.GET("/system")),
    {
      poller: useBackgroundChangesPoller(),
    },
  );
  return { report, reload };
}

/** Retiring a machine: the request's state, and the action. */
export interface NodeRetiring extends RequestState {
  /** Retires the node; then runs onRetired. */
  readonly retireNode: (nodeName: string, onRetired: () => void) => void;
}

/** Retiring a node from the server, a refusal said in describeFailure's words. */
export function useNodeRetiring(describeFailure: (cause: unknown) => string): NodeRetiring {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    retireNode: (nodeName, onRetired) => {
      request.runRequest(async (idempotencyKey) => {
        throwIfRefused(
          await api.POST("/nodes/{name}/retire", {
            params: { path: { name: nodeName } },
            ...idempotent(idempotencyKey),
          }),
        );
        onRetired();
      });
    },
  };
}
