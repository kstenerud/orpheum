// SPDX-License-Identifier: MPL-2.0

/**
 * A person's report of a problem, sent to the server's admins (POST /problem-reports, D590): handed
 * at Send to the page's queue, which sends it in the background (D900), once however often it is
 * sent (D244 §4).
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { throwIfRefused } from "./problem.ts";
import { createProblemReportQueue, type ProblemReportQueue } from "./problem-report-queue.ts";
import { useServices } from "./services.ts";

/** A problem report as the server takes it. */
type ProblemReport = components["schemas"]["MakeProblemReportBody"];

/** The route a report's playback names. */
type ProblemReportRoute = NonNullable<components["schemas"]["ProblemReportPlaybackBody"]["route"]>;

/** The page's queue for each server it talks to: one Api, one queue, as long as the page lives. */
const queues = new WeakMap<Api, ProblemReportQueue<ProblemReport>>();

/** The queue that sends reports to api's server, made the first time it is asked for. */
function queueFor(api: Api): ProblemReportQueue<ProblemReport> {
  const known = queues.get(api);
  if (known !== undefined) {
    return known;
  }
  const made = createProblemReportQueue<ProblemReport>(async (body, idempotencyKey) => {
    throwIfRefused(await api.POST("/problem-reports", { body, ...idempotent(idempotencyKey) }));
  });
  queues.set(api, made);
  return made;
}

/** Hands a report to the page's queue, with the route its playback takes as it is sent. */
export function useProblemReportSending(): (report: ProblemReport) => void {
  const { api, pathMoves } = useServices();
  return (report) => {
    void withRoute(report, pathMoves?.route).then((body) => {
      queueFor(api).add(body);
    });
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
