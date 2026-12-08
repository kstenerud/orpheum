// SPDX-License-Identifier: MPL-2.0

/**
 * A person's report of a problem, sent to the server's admins (POST /problem-reports, D590): once a
 * click, however often it is sent (D244 §4).
 */

import type { components } from "@orpheum/sdk";

import { idempotent } from "./idempotent.ts";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest } from "./use-request.ts";

/** A problem report as the server takes it. */
export type ProblemReport = components["schemas"]["MakeProblemReportBody"];

/** The sending: whether it runs, why it failed, and sending a report. */
export interface ProblemReportSending {
  readonly isBusy: boolean;
  /** Why the last sending failed, in the words describeFailure gave; undefined otherwise. */
  readonly problem: string | undefined;
  /** Sends report, made when the click runs, then calls onSent once the server took it. */
  readonly send: (report: () => ProblemReport, onSent: () => void) => void;
}

/** Sending a problem report, a failure told in describeFailure's words. */
export function useProblemReportSending(
  describeFailure: (cause: unknown) => string,
): ProblemReportSending {
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    send: (report, onSent) => {
      runRequest(async (idempotencyKey) => {
        throwIfRefused(
          await api.POST("/problem-reports", { body: report(), ...idempotent(idempotencyKey) }),
        );
        onSent();
      });
    },
  };
}
