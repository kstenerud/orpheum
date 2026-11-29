// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { failuresSentMost, sendFailuresTo } from "./problem.ts";
import { reportUncaught } from "./uncaught.ts";

/** An event of type carrying fields, as a window's ErrorEvent or PromiseRejectionEvent does. */
function eventOf(type: string, fields: Record<string, unknown>): Event {
  return Object.assign(new Event(type), fields);
}

describe("reportUncaught", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sendFailuresTo(() => undefined);
  });

  // Nothing the page did not catch reached the server (D590 §2).
  it("reports an error thrown to the top and a rejection no one handled, within the page's bound", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const page = new EventTarget();
    const stop = reportUncaught(page);
    page.dispatchEvent(eventOf("error", { error: new TypeError("x is undefined") }));
    page.dispatchEvent(eventOf("error", { message: "Script error." }));
    page.dispatchEvent(eventOf("unhandledrejection", { reason: new Error("a fetch failed") }));
    expect(sent).toEqual(["TypeError: x is undefined", "Script error.", "Error: a fetch failed"]);
    for (let count = 0; count < failuresSentMost + 5; count += 1) {
      page.dispatchEvent(eventOf("unhandledrejection", { reason: "x".repeat(600) }));
    }
    expect(sent).toHaveLength(failuresSentMost);
    expect(sent.at(-1)).toHaveLength(500);
    stop();
  });

  // The loader hears its window, and the client it runs in the same page asks for the same.
  it("hears a page once however often it is asked, so a failure is reported once", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const page = new EventTarget();
    const stop = reportUncaught(page);
    reportUncaught(page);
    page.dispatchEvent(eventOf("error", { error: new TypeError("x is undefined") }));
    expect(sent).toEqual(["TypeError: x is undefined"]);
    stop();
    page.dispatchEvent(eventOf("error", { error: new TypeError("y is undefined") }));
    expect(sent).toHaveLength(1);
  });

  it("drops a failure to report one, never reporting it, and lets the page go once stopped", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => {
      sent.push(text);
      throw new Error("the sink failed");
    });
    const page = new EventTarget();
    const stop = reportUncaught(page);
    expect(() => page.dispatchEvent(eventOf("error", { error: new Error("once") }))).not.toThrow();
    expect(sent).toEqual(["Error: once"]);
    stop();
    page.dispatchEvent(eventOf("error", { error: new Error("after") }));
    expect(sent).toEqual(["Error: once"]);
  });
});
