// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import type * as problemModule from "./problem.ts";

/** problem.ts afresh, its recent failures and its sink empty, as a page load has them. */
async function freshProblem(): Promise<typeof problemModule> {
  vi.resetModules();
  return await import("./problem.ts");
}

describe("recentFailures (D590 §2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // A problem report held none of the page's own errors: only those the core's log was sent.
  it("keeps the page's last failures with their code, what failed and when, sent on or not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_700_000_000_000);
    const problem = await freshProblem();
    // No sink: the page is signed out, and nothing is sent on.
    problem.reportFailure(new Error("signed out"));
    vi.setSystemTime(1_700_000_001_000);
    problem.reportFailure(new Error("the film stopped"), "Orpheum: playback failed", {
      code: "decode",
      whatFailed: "the decoder",
      fileId: 7,
    });
    expect(problem.recentFailures()).toEqual([
      { message: "Error: signed out", failedAtMs: 1_700_000_000_000 },
      {
        message: "Error: the film stopped",
        code: "decode",
        whatFailed: "the decoder",
        failedAtMs: 1_700_000_001_000,
      },
    ]);
  });

  it("keeps the last recentFailuresMost, past the bound of those sent on, and keeps no note", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const problem = await freshProblem();
    const sent: string[] = [];
    problem.sendFailuresTo((text) => sent.push(text));
    const reported = problem.failuresSentMost + problem.recentFailuresMost;
    for (let count = 0; count < reported; count += 1) {
      problem.reportFailure(new Error(`failure ${String(count)}`));
    }
    problem.noteForTheLog("a note, not a failure");
    const recent = problem.recentFailures();
    expect(recent).toHaveLength(problem.recentFailuresMost);
    expect(recent[0]?.message).toBe(
      `Error: failure ${String(reported - problem.recentFailuresMost)}`,
    );
    expect(recent.at(-1)?.message).toBe(`Error: failure ${String(reported - 1)}`);
    expect(sent).toHaveLength(problem.failuresSentMost);
  });

  // The core refuses a text with a control character, line end or terminal escape (D590 §3).
  it("makes each text one line within the core's bound, and keeps only a code in a code's form", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const problem = await freshProblem();
    problem.reportFailure(new Error("first\nsecond\u001b[31m third"), undefined, {
      code: "not a code",
      whatFailed: `a\r\n${"w".repeat(600)}`,
    });
    const [kept] = problem.recentFailures();
    expect(kept?.message).toBe("Error: first second [31m third");
    expect(kept?.code).toBeUndefined();
    expect(kept?.whatFailed).toHaveLength(500);
    expect(kept?.whatFailed?.startsWith("a  w")).toBe(true);
  });

  it("gives a copy, so a reader cannot change what the page keeps", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const problem = await freshProblem();
    problem.reportFailure(new Error("once"));
    const read = problem.recentFailures() as unknown[];
    read.length = 0;
    expect(problem.recentFailures()).toHaveLength(1);
  });
});
