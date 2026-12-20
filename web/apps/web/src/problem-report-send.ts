// SPDX-License-Identifier: MPL-2.0

/**
 * A person's report of a problem, sent to the server's admins (POST /problem-reports, D590): once a
 * click, however often it is sent (D244 §4).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "./idempotent.ts";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

/** A problem report as the server takes it. */
type ProblemReport = components["schemas"]["MakeProblemReportBody"];

/** The route a report's playback names. */
type ProblemReportRoute = NonNullable<components["schemas"]["ProblemReportPlaybackBody"]["route"]>;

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
  const { api, pathMoves } = useServices();
  const { isBusy, problem, runRequest } = useRequest(describeFailure);
  return {
    isBusy,
    problem,
    send: (report, onSent) => {
      runRequest(async (idempotencyKey) => {
        const body = await withRoute(report(), pathMoves?.route);
        throwIfRefused(await api.POST("/problem-reports", { body, ...idempotent(idempotencyKey) }));
        onSent();
      });
    },
  };
}

/**
 * report with the route the page's media take now in its playback (D761 §6), asked as it is sent:
 * the connection's selected pair is read from its statistics, which the browser gives in a promise.
 * A report with no playback, or a page that cannot say, goes as it is.
 */
async function withRoute(
  report: ProblemReport,
  route: (() => Promise<ProblemReportRoute | undefined>) | undefined,
): Promise<ProblemReport> {
  const said = report.playback === undefined ? undefined : await route?.().catch(() => undefined);
  return said === undefined || report.playback === undefined
    ? report
    : { ...report, playback: { ...report.playback, route: said } };
}
