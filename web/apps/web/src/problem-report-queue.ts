// SPDX-License-Identifier: MPL-2.0

/**
 * The page's problem reports waiting to reach the server (D900): Report a problem closes at Send, and
 * its report is sent from here, in the background, one at a time, oldest first, tried again after a
 * wait that grows while it fails for now, dropped once the server refuses it for good. Nothing is
 * shown either way; each drop is reported as the page's failures are (reportFailure).
 */

import { isPathLost } from "@orpheum/sdk/failure-verdict";
import { reportFailure } from "@orpheum/sdk/problem";

import { pathLostRetryAfterMs } from "./discovery-retry.ts";
import { newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { ApiProblem } from "./problem.ts";

/** The most reports the queue keeps waiting: a report sent with this many waiting is dropped. */
const problemReportsWaitingMost = 3;

/**
 * The codes of a refusal that may pass, so the report is sent again (D900 §3): the server not
 * answering (a gateway's 502–504), rate-limited, migrating, or failing inside. Any other refusal a
 * retry would not change.
 */
const passingCodes: ReadonlySet<string> = new Set([
  "notAnswering",
  "rateLimited",
  "migrating",
  "internal",
]);

/** Whether a send that failed with cause is tried again: the path lost, or a refusal that may pass. */
function isWorthRetrying(cause: unknown): boolean {
  return isPathLost(cause) || (cause instanceof ApiProblem && passingCodes.has(cause.code));
}

/** One report waiting: its body, and the key every send of it carries (D244 §4). */
interface Waiting<R> {
  readonly report: R;
  readonly idempotencyKey: string;
}

/** The queue: add a report to send. */
export interface ProblemReportQueue<R> {
  readonly add: (report: R) => void;
}

/**
 * A queue that sends each report added with send, by its Idempotency-Key: the next once one is
 * taken or dropped; after a failure worth retrying, the same again after pathLostRetryAfterMs of
 * the failures in a row.
 */
export function createProblemReportQueue<R>(
  send: (report: R, idempotencyKey: string) => Promise<void>,
): ProblemReportQueue<R> {
  const waiting: Waiting<R>[] = [];
  let isSending = false;
  let failuresInARow = 0;
  const next = (): void => {
    const first = waiting[0];
    if (isSending || first === undefined) {
      return;
    }
    isSending = true;
    send(first.report, first.idempotencyKey).then(
      () => {
        done();
      },
      (cause: unknown) => {
        isSending = false;
        if (!isWorthRetrying(cause)) {
          reportFailure(cause, "Orpheum: a problem report the server refused was dropped");
          done();
          return;
        }
        failuresInARow += 1;
        setTimeout(next, pathLostRetryAfterMs(failuresInARow));
      },
    );
  };
  const done = (): void => {
    isSending = false;
    failuresInARow = 0;
    waiting.shift();
    next();
  };
  return {
    add: (report) => {
      if (waiting.length >= problemReportsWaitingMost) {
        reportFailure(
          new Error("three problem reports wait to be sent"),
          "Orpheum: a problem report was dropped",
        );
        return;
      }
      waiting.push({ report, idempotencyKey: newIdempotencyKey() });
      next();
    },
  };
}
