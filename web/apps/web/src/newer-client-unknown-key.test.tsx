// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { sendFailuresTo } from "@orpheum/sdk/problem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clientScriptHeader, createUpdateWatch, type UpdateWatch } from "./app-update.ts";
import type { StringStorage } from "./browser-storage.ts";
import { answerUnknownKey, newerClientOver, type NewerClient } from "./newer-client.ts";
import { testServices } from "./test-services.tsx";

afterEach(() => {
  sendFailuresTo(() => undefined);
  vi.restoreAllMocks();
});

function memoryStorage(): StringStorage {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
    removeItem: (key) => {
      kept.delete(key);
    },
  };
}

/**
 * A page running ownScript, whose server serves the client served: the page, its update watch, its
 * reload and how many times the server was asked anything.
 */
function pageServed(
  ownScript: string | undefined,
  served: string,
): {
  readonly client: NewerClient;
  readonly watch: UpdateWatch;
  readonly reload: () => void;
  readonly asked: () => number;
} {
  const watch = createUpdateWatch(memoryStorage);
  let asked = 0;
  const services = testServices(undefined, "/together", async () => {
    asked += 1;
    await Promise.resolve();
    return new Response(JSON.stringify({ status: "ready", reasons: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json", [clientScriptHeader]: served },
    });
  });
  services.api.use(watch.middleware(ownScript));
  const reload = vi.fn<() => void>();
  return {
    client: { ...newerClientOver(services.api, ownScript, { watch }), reload },
    watch,
    reload,
    asked: () => asked,
  };
}

/** The failures a run sends to the core's log. */
function failuresSent(): string[] {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sent: string[] = [];
  sendFailuresTo((text) => sent.push(text));
  return sent;
}

// D675 §12: the core heard the page's hello, so it speaks the page's version, and a key it does not
// know is how a bug is seen; the server is asked nothing for it.
describe("a key the core refused in a Watch Together message (D670)", () => {
  it("is a bug in this client, reported, even on a page older than the client served, and asks the server nothing", async () => {
    const sent = failuresSent();
    const { client, watch, reload, asked } = pageServed("index-OLD.js", "index-NEW.js");
    answerUnknownKey("tMonoo", "together", client);
    await Promise.resolve();
    expect(asked()).toBe(0);
    expect(watch.isOutdated()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(sent.join("\n")).toMatch(/"tMonoo".*index-OLD\.js.*a bug in this client \(D670\)/u);
  });

  it("on the page of the client served, reports a bug in this client and reloads nothing", () => {
    const sent = failuresSent();
    const { client, watch, reload } = pageServed("index-NOW.js", "index-NOW.js");
    answerUnknownKey("tMonoo", "together", client);
    expect(watch.isOutdated()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(sent.join("\n")).toMatch(/"tMonoo".*index-NOW\.js.*a bug in this client/u);
  });

  it("on a page with no build of the core's own, a discovery's or a development page, reports a bug", () => {
    const sent = failuresSent();
    answerUnknownKey("rat", "together", undefined);
    expect(sent.join("\n")).toMatch(/"rat".*no build of the core's own.*a bug in this client/u);
  });
});

describe("a key the core refused in a live message (D673)", () => {
  it("on the page of the client served, reports a bug in this client's live message", () => {
    const sent = failuresSent();
    const { client, reload } = pageServed("index-NOW.js", "index-NOW.js");
    answerUnknownKey("isBehindd", "live", client);
    expect(reload).not.toHaveBeenCalled();
    expect(sent.join("\n")).toMatch(
      /a live connection's message .*"isBehindd".*index-NOW\.js.*a bug in this client \(D673\)/u,
    );
    expect(sent.join("\n")).not.toContain("Watch Together");
  });

  it("on a page older than the client served, is a bug all the same, and asks the server nothing", async () => {
    const sent = failuresSent();
    const { client, watch, asked } = pageServed("index-OLD.js", "index-NEW.js");
    answerUnknownKey("isBehindd", "live", client);
    await Promise.resolve();
    expect(asked()).toBe(0);
    expect(watch.isOutdated()).toBe(false);
    expect(sent.join("\n")).toMatch(/"isBehindd".*a bug in this client \(D673\)/u);
  });
});
