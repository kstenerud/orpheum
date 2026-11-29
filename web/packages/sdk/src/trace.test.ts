// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { clientProblemOf, oneLine } from "./problem.ts";
import { traceOf } from "./trace.ts";

const origin = "https://orpheum.example";

/** An error whose stack is lines. */
function erredWith(lines: string[]): Error {
  const error = new Error("a failure");
  error.stack = lines.join("\n");
  return error;
}

describe("a failure's trace", () => {
  // The core takes only entries of a function, one of the client's own scripts, a line and a
  // column (D590 §3): another origin's script, an extension's or an inline one's are not the client's.
  it("holds the entries of the client's own scripts alone, in Chrome's form", () => {
    const error = erredWith([
      "TypeError: a failure",
      `    at Object.render [as current] (${origin}/assets/index-1a2b3c.js:1:4012)`,
      `    at async signIn (${origin}/assets/index-1a2b3c.js:1:900)`,
      "    at chrome-extension://abc/content.js:3:4",
      "    at https://elsewhere.example/assets/x.js:1:1",
      `    at ${origin}/assets/vendor-9z.js:3:2`,
      `    at ${origin}/index.html:20:5`,
      "    at Promise.all (index 0)",
    ]);
    expect(traceOf(error, origin)).toEqual([
      { function: "Object.render", file: "/assets/index-1a2b3c.js", line: 1, column: 4012 },
      { function: "signIn", file: "/assets/index-1a2b3c.js", line: 1, column: 900 },
      { function: "<anonymous>", file: "/assets/vendor-9z.js", line: 3, column: 2 },
    ]);
  });

  it("reads Firefox's and Safari's form too, and nothing of a cause that is no Error", () => {
    const error = erredWith([
      `play/<@${origin}/assets/index-1a2b3c.js:1:812`,
      `@${origin}/assets/index-1a2b3c.js:2:7`,
      "moz-extension://abc/x.js:1:1",
    ]);
    expect(traceOf(error, origin)).toEqual([
      { function: "play", file: "/assets/index-1a2b3c.js", line: 1, column: 812 },
      { function: "<anonymous>", file: "/assets/index-1a2b3c.js", line: 2, column: 7 },
    ]);
    expect(traceOf("a failure", origin)).toEqual([]);
    expect(traceOf({ stack: `at x (${origin}/assets/a.js:1:1)` }, origin)).toEqual([]);
  });

  it("keeps the innermost 20 entries", () => {
    const lines = Array.from(
      { length: 30 },
      (_, index) => `    at f${String(index)} (${origin}/assets/a.js:1:1)`,
    );
    const trace = traceOf(erredWith(lines), origin);
    expect(trace).toHaveLength(20);
    expect(trace[0]?.function).toBe("f0");
  });
});

describe("a report's texts", () => {
  // The core refuses a line end, a terminal escape or a line separator in any text (D590 §3).
  it("are each one line of plain text", () => {
    expect(oneLine("one\ntwo\r\u001b[2J three ")).toBe("one two  [2J three ");
    const trace = [{ function: "play", file: "/assets/a.js", line: 1, column: 2 }];
    expect(
      clientProblemOf(
        {
          text: "Error: a\nfailure",
          level: "failure",
          facts: { whatFailed: "x\ty", trace },
        },
        "/play/1\n",
      ),
    ).toEqual({ message: "Error: a failure", page: "/play/1 ", whatFailed: "x y", trace });
  });
});
