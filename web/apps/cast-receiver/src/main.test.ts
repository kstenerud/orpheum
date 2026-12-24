// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { idleClosesAfterMs } from "./idle.ts";
import { waitingWords } from "./idle-screen.ts";
import mainSource from "./main.ts?raw";

const ownToSorted = Reflect.getOwnPropertyDescriptor(Array.prototype, "toSorted");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (ownToSorted !== undefined) {
    Reflect.defineProperty(Array.prototype, "toSorted", ownToSorted);
  }
});

/** The modules a source imports as it loads, in order: its static imports, never `import type`. */
function staticImportsOf(source: string): string[] {
  const imports = source.matchAll(/^import\s+(?!type\s)(?:[^;]*?\sfrom\s+)?"([^"]+)";/gmsu);
  return [...imports].map((each) => each[1] ?? "");
}

describe("the receiver's entry point", () => {
  it("fills what Chromium 90 lacks before anything it imports is loaded", async () => {
    // ES modules are evaluated in the order they are imported, so the fill runs before the rest only
    // as main.ts's first import; the receiver's own modules may not be mocked to watch it (web lint).
    expect(staticImportsOf(mainSource)[0]).toBe("./old-engine.ts");
    vi.useFakeTimers();
    // As on the 3rd-generation Chromecast's Chromium 90, which has no toSorted (Chrome 110).
    Reflect.deleteProperty(Array.prototype, "toSorted");
    await import("./main.ts");
    expect("toSorted" in Array.prototype).toBe(true);
    expect([3, 1, 2].toSorted()).toEqual([1, 2, 3]);
  });

  it("stops CAF's receiver, closing the cast, once it has had nothing playing for 5 minutes", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.replaceChildren();
    const stop = vi.fn();
    const context = {
      addCustomMessageListener: () => undefined,
      addEventListener: () => undefined,
      start: () => undefined,
      sendCustomMessage: () => undefined,
      stop,
    };
    // CAF's own names, which are not this tree's camelCase: the options an object, as CAF's are.
    const system = Object.fromEntries<unknown>([
      ["MessageType", Object.fromEntries([["JSON", "JSON"]])],
      ["EventType", {}],
    ]);
    const framework = Object.fromEntries<unknown>([
      ["CastReceiverOptions", Object],
      ["CastReceiverContext", { getInstance: () => context }],
      ["system", system],
    ]);
    vi.stubGlobal("cast", { framework });
    await import("./main.ts");
    vi.advanceTimersByTime(idleClosesAfterMs - 1);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(stop).toHaveBeenCalledOnce();
  });
  it("shows its idle screen, the TV not looking switched off, as it starts with nothing on it (D821)", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.replaceChildren();
    await import("./main.ts");
    const screen = document.querySelector<HTMLElement>(".receiver__idle");
    expect(screen?.hidden).toBe(false);
    expect(screen?.textContent).toBe(waitingWords);
  });
  it("reports what the receiver does not catch, as a page does (D590 §2, §4)", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.replaceChildren();
    await import("./main.ts");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const uncaught = new Error("a receiver's failure no one caught");
      window.dispatchEvent(new ErrorEvent("error", { error: uncaught, message: uncaught.message }));
      expect(consoleError).toHaveBeenCalledWith(
        "Orpheum: the page did not catch a failure",
        uncaught,
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("notes for the core's log, as it answers a sender, the senders CAF has connected and their comings (VQ482)", async () => {
    vi.resetModules();
    document.body.replaceChildren();
    // A test reaches no core: the cast under a grant fails, answered as such.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in a test")));
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const messages: ((event: unknown) => void)[] = [];
    const events: ((event: unknown) => void)[] = [];
    const context = {
      addCustomMessageListener: (_namespace: unknown, listener: (event: unknown) => void) => {
        messages.push(listener);
      },
      addEventListener: (_type: unknown, listener: (event: unknown) => void) => {
        events.push(listener);
      },
      start: () => undefined,
      sendCustomMessage: () => undefined,
      stop: () => undefined,
      getSenders: () => [{ id: "sender-0c9e8f", userAgent: "Mozilla/5.0 (Macintosh)" }],
    };
    // CAF's own names, which are not this tree's camelCase: the options an object, as CAF's are.
    const system = Object.fromEntries<unknown>([
      ["MessageType", Object.fromEntries([["JSON", "JSON"]])],
      ["EventType", Object.fromEntries([["SENDER_CONNECTED", "senderconnected"]])],
    ]);
    const framework = Object.fromEntries<unknown>([
      ["CastReceiverOptions", Object],
      ["CastReceiverContext", { getInstance: () => context }],
      ["system", system],
    ]);
    vi.stubGlobal("cast", { framework });
    await import("./main.ts");
    events[0]?.({ senderId: "sender-0c9e8f", userAgent: "Mozilla/5.0 (Macintosh)" });
    messages[0]?.({
      data: {
        type: "guest",
        grant: "a grant",
        reach: {
          clientApi: "https://discovery.example/client/v1",
          coreId: "k7xq2",
          fingerprint: "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw",
          clientOrigin: "https://client.example",
          locator: "the-senders-locator",
        },
      },
    });
    await vi.waitFor(() => {
      expect(debug).toHaveBeenCalledWith(
        "Orpheum:",
        expect.stringMatching(
          /^the receiver answered failed at .* 1 connected \(0c9e8f \(Mac\)\); .* SENDER_CONNECTED 0c9e8f \(Mac\)$/u,
        ),
      );
    });
  });
});
