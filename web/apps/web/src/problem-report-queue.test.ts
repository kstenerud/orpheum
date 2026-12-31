// SPDX-License-Identifier: MPL-2.0

import { ApiProblem } from "@orpheum/sdk/problem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createProblemReportQueue } from "./problem-report-queue.ts";

/** A refusal carrying code, as throwIfRefused throws it. */
function refused(code: string): ApiProblem {
  return new ApiProblem({ code, message: code });
}

/** Each send: the report and the key it carried. */
interface Sent {
  readonly report: string;
  readonly idempotencyKey: string;
}

/** A queue whose sends are kept in sent, each answered by the next of answers (taken when none left). */
function queueAnswering(answers: (() => Promise<void>)[]): {
  readonly add: (report: string) => void;
  readonly sent: Sent[];
} {
  const sent: Sent[] = [];
  const queue = createProblemReportQueue<string>(async (report, idempotencyKey) => {
    sent.push({ report, idempotencyKey });
    await (answers.shift() ?? (() => Promise.resolve()))();
  });
  return { add: queue.add, sent };
}

/** Lets the sends started so far settle. */
async function settled(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

/** The console's errors, where each drop is reported (reportFailure). */
let reported = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  reported = vi.fn();
  vi.spyOn(console, "error").mockImplementation(reported);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the page's queue of problem reports (D900)", () => {
  it("sends one at a time, oldest first, the next once the first is taken", async () => {
    let answerFirst: () => void = () => undefined;
    const first = new Promise<void>((resolve) => {
      answerFirst = resolve;
    });
    const { add, sent } = queueAnswering([() => first]);
    add("first");
    add("second");
    await settled();
    expect(sent.map((each) => each.report)).toEqual(["first"]);
    answerFirst();
    await settled();
    expect(sent.map((each) => each.report)).toEqual(["first", "second"]);
  });

  // §3: a lost path or a refusal that may pass is sent again, with the same key, after 5 s, then 10 s.
  it.each([
    ["the path lost", new TypeError("Failed to fetch")],
    ["rate-limited", refused("rateLimited")],
    ["not answering", refused("notAnswering")],
    ["migrating", refused("migrating")],
    ["failing inside", refused("internal")],
  ])(
    "sends a report again when %s, by the same key, waiting longer each time",
    async (_, cause) => {
      const { add, sent } = queueAnswering([
        () => Promise.reject(cause),
        () => Promise.reject(cause),
      ]);
      add("no sound");
      await settled();
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(4_999);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(9_999);
      expect(sent).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent).toHaveLength(3);
      expect(new Set(sent.map((each) => each.idempotencyKey)).size).toBe(1);
    },
  );

  it("drops a report the server refuses for good, and sends the next", async () => {
    const { add, sent } = queueAnswering([() => Promise.reject(refused("invalidRequest"))]);
    add("refused");
    add("next");
    await settled();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sent.map((each) => each.report)).toEqual(["refused", "next"]);
    expect(reported).toHaveBeenCalledOnce();
  });

  it("keeps three waiting and drops a fourth", async () => {
    let answerFirst: () => void = () => undefined;
    const first = new Promise<void>((resolve) => {
      answerFirst = resolve;
    });
    const { add, sent } = queueAnswering([() => first]);
    for (const report of ["1", "2", "3", "4"]) {
      add(report);
    }
    await settled();
    answerFirst();
    await settled();
    expect(sent.map((each) => each.report)).toEqual(["1", "2", "3"]);
    expect(reported).toHaveBeenCalledOnce();
  });

  it("gives each report a key of its own", async () => {
    const { add, sent } = queueAnswering([]);
    add("1");
    add("2");
    await settled();
    expect(sent.map((each) => each.report)).toEqual(["1", "2"]);
    expect(sent[0]?.idempotencyKey).not.toBe(sent[1]?.idempotencyKey);
  });
});
