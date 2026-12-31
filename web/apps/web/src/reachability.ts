// SPDX-License-Identifier: MPL-2.0

/**
 * Whether the server is reached from outside (D243 §7), as the admin asks it checked: the request
 * (POST /system/reachability), how it is going, and the report it answers.
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/** One check's report: where the name points, and each hop's outcome. */
export type ReachabilityReport = components["schemas"]["ReachabilityOutputBody"];

/** Checking reachability: the request's state, and the action. */
export interface ReachabilityCheck extends RequestState {
  /** Checks now; then hands the report to onReport. */
  readonly check: (onReport: (report: ReachabilityReport) => void) => void;
}

/** Checking whether the server is reached from outside, a refusal said in describeFailure's words. */
export function useReachabilityCheck(
  describeFailure: (cause: unknown) => string,
): ReachabilityCheck {
  const { api } = useServices();
  const request = useRequest(describeFailure);
  return {
    ...request,
    check: (onReport) => {
      request.runRequest(async (idempotencyKey) => {
        onReport(dataOrThrow(await api.POST("/system/reachability", idempotent(idempotencyKey))));
      });
    },
  };
}
