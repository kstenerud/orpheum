// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { sendFailuresTo } from "@orpheum/sdk";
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

/** A page running ownScript, whose server serves the client served, and the page's update watch. */
function pageServed(
  ownScript: string | undefined,
  served: string,
): { readonly client: NewerClient; readonly watch: UpdateWatch; readonly reload: () => void } {
  const watch = createUpdateWatch(memoryStorage);
  const services = testServices(undefined, "/together", async () => {
    await Promise.resolve();
    return new Response(JSON.stringify({ status: "ready", reasons: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json", [clientScriptHeader]: served },
    });
  });
  services.api.use(watch.middleware(ownScript));
  const reload = vi.fn<() => void>();
  return { client: { ...newerClientOver(services.api, ownScript, watch), reload }, watch, reload };
}

/** The failures a run sends to the core's log. */
function failuresSent(): string[] {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sent: string[] = [];
  sendFailuresTo((text) => sent.push(text));
  return sent;
}

// The owner, 2026-12-10: "The client should either do a reload on its own, or tell the user to reload if
// it can't."
describe("a key the core refused in a Watch Together message (D670)", () => {
  it("on a page older than the client served, has the page load that client as an out-of-date page does", async () => {
    const sent = failuresSent();
    const { client, watch, reload } = pageServed("index-OLD.js", "index-NEW.js");
    await answerUnknownKey("tMonoo", "together", client);
    expect(watch.isOutdated()).toBe(true);
    expect(reload).not.toHaveBeenCalled(); // the update watch's, at the first safe moment
    expect(sent).toEqual([]);
  });

  it("on the page of the client served, reports a bug in this client and reloads nothing", async () => {
    const sent = failuresSent();
    const { client, watch, reload } = pageServed("index-NOW.js", "index-NOW.js");
    await answerUnknownKey("tMonoo", "together", client);
    expect(watch.isOutdated()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(sent.join("\n")).toMatch(/"tMonoo".*index-NOW\.js.*a bug in this client/u);
  });

  it("where the server cannot be asked which client it serves, reports the key and calls it no bug", async () => {
    const sent = failuresSent();
    const watch = createUpdateWatch(memoryStorage);
    const services = testServices(undefined, "/together", async () => {
      await Promise.resolve();
      throw new TypeError("the server is not reached");
    });
    services.api.use(watch.middleware("index-OLD.js"));
    const client = newerClientOver(services.api, "index-OLD.js", watch);
    expect(await client.isServed()).toBeUndefined();
    await answerUnknownKey("tMonoo", "together", client);
    expect(sent.join("\n")).toMatch(/"tMonoo".*could not be asked.*not known/u);
    expect(sent.join("\n")).not.toContain("a bug in this client");
  });

  it("on a development page, which never reloads, reports a bug", async () => {
    const sent = failuresSent();
    await answerUnknownKey("rat", "together", undefined);
    expect(sent.join("\n")).toMatch(/"rat".*development page.*a bug in this client/u);
  });
});

describe("a key the core refused in a live message (D673)", () => {
  it("on the page of the client served, reports a bug in this client's live message", async () => {
    const sent = failuresSent();
    const { client, reload } = pageServed("index-NOW.js", "index-NOW.js");
    await answerUnknownKey("isBehindd", "live", client);
    expect(reload).not.toHaveBeenCalled();
    expect(sent.join("\n")).toMatch(
      /a live connection's message .*"isBehindd".*index-NOW\.js.*a bug in this client \(D673\)/u,
    );
    expect(sent.join("\n")).not.toContain("Watch Together");
  });

  it("on a page older than the client served, has the page load that client as an out-of-date page does", async () => {
    const sent = failuresSent();
    const { client, watch } = pageServed("index-OLD.js", "index-NEW.js");
    await answerUnknownKey("isBehindd", "live", client);
    expect(watch.isOutdated()).toBe(true);
    expect(sent).toEqual([]);
  });
});
