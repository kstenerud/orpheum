// SPDX-License-Identifier: MPL-2.0

/**
 * What happened when a page could not reach its server or start, as text for its person to copy and
 * send (what-happened.tsx draws it, to copy and to read).
 */

import { stepsSoFar } from "@orpheum/sdk/steps";

/**
 * What happened when a device could not reach its server, for a tester to send whoever runs it
 * (discovery-core.md K16, the protocol's §3.6): the server, the addresses tried, what failed and
 * the browser. It names no person and holds no secret: a server's id and its published names are
 * what any link of it carries. The page it is copied from puts its own heading first, saying what
 * that page says (CredentialsForm's after). The steps the page took come last (stepsText).
 */
export function whatHappened(
  reached: {
    readonly coreId: string | undefined;
    /** The core's names the page tried; undefined where it found no way in to try. */
    readonly addressesTried: readonly string[] | undefined;
    readonly problem: unknown;
  },
  userAgent: string,
  steps: readonly string[] = stepsSoFar(),
): string {
  const failed = failedText(reached.problem);
  return [
    `Server: ${reached.coreId ?? "not found"}`,
    `Addresses tried: ${addressesText(reached.addressesTried)}`,
    `What failed: ${failed}`,
    `Browser: ${userAgent}`,
    ...stepsText(steps),
  ].join("\n");
}

/**
 * The addresses a page tried, as text. A way in that named none was tried over WebRTC alone, as the
 * page away from home does at a core whose discovery gives it no name to try, and says so: a bare
 * "none" read as though nothing was tried at all (the owner's train, 2026-11-13).
 */
function addressesText(tried: readonly string[] | undefined): string {
  if (tried === undefined) {
    return "none";
  }
  return tried.length === 0
    ? "none: the server named no address to try from here, so only WebRTC was tried"
    : tried.join(", ");
}

/**
 * The lines telling the steps a page took to reach its core (the SDK's noteStep), each indented
 * under a heading, or none where it took none: which step it reached is what says where a
 * connection the core held was lost (plan item 15, 2026-11-02).
 */
export function stepsText(steps: readonly string[]): readonly string[] {
  return steps.length === 0 ? [] : ["Steps:", ...steps.map((step) => `  ${step}`)];
}

/**
 * What failed, as text: the problem's message, each alternative an AggregateError holds and each
 * cause behind it, a few deep. An AggregateError's own message is often empty, and said alone it
 * hid a core's refusal of the device's key behind "What failed:" and nothing (the owner's Fire TV,
 * 2026-10-28).
 */
export function failedText(problem: unknown, depth = 0): string {
  if (!(problem instanceof Error)) {
    return String(problem);
  }
  const parts = problem.message === "" ? [] : [problem.message];
  if (depth < 4 && problem instanceof AggregateError) {
    const alternatives: readonly unknown[] = Array.from<unknown>(problem.errors);
    parts.push(...alternatives.map((each) => failedText(each, depth + 1)));
  }
  if (depth < 4 && problem.cause !== undefined) {
    parts.push(`because ${failedText(problem.cause, depth + 1)}`);
  }
  return parts.join("; ");
}
