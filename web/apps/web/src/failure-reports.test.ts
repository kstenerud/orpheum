// SPDX-License-Identifier: MPL-2.0

import { createApi } from "@orpheum/sdk/client";
import { ApiProblem, noteForTheLog, reportFailure } from "@orpheum/sdk/problem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sendFailuresToConnect, sendFailuresToCore } from "./failure-reports.ts";
import { createSession } from "./session.ts";
import { failOnUnexpectedRequests, servedBy, type Heard } from "./test-dom.tsx";

describe("the page's failures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // This file never mounts, so it owns the check unmount() would otherwise do for it (finding 2,
    // test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
    failOnUnexpectedRequests();
  });

  // The sign-in page's and setup's failures reached no log (D590 §3).
  it("reach the core's log with the page's path, signed out as a stranger's", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy(
      {
        "POST /client-problems": [204, undefined],
        "POST /client-problems/stranger": [204, undefined],
      },
      heard,
    );
    sendFailuresToCore(api, { session }, () => "/play/17");
    reportFailure(new TypeError("Failed to fetch"));
    session.signIn("token", { deviceId: 5 });
    reportFailure(new TypeError("Failed to fetch"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual([
      {
        methodAndPath: "POST /client-problems/stranger",
        body: { code: "unknown", message: "TypeError: Failed to fetch", page: "/play/17" },
      },
      {
        methodAndPath: "POST /client-problems",
        body: { message: "TypeError: Failed to fetch", page: "/play/17" },
      },
    ]);
  });

  // A Watch Together guest by link alone holds no session: their failures went to the stranger's
  // route, not as a signed-in page's do (D590 §3; the logging proposal's E2).
  it("reach the core's log by the guest's membership where the browser keeps one and no session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const asked: string[] = [];
    const api = createApi({
      origin: "https://core.example",
      getToken: () => undefined,
      fetch: (request) => {
        asked.push(
          `${request.method} ${new URL(request.url).pathname} ${request.headers.get("Authorization") ?? "none"}`,
        );
        return Promise.resolve(new Response(null, { status: 204 }));
      },
    });
    let credential: string | undefined = "the-guests-membership";
    const membership = (): string | undefined => credential;
    sendFailuresToCore(api, { session: createSession(undefined), membership }, () => "/together/3");
    reportFailure(new Error("the player failed: decode"), "a test", { code: "decode", fileId: 7 });
    credential = undefined;
    reportFailure(new TypeError("Failed to fetch"));
    await vi.waitFor(() => {
      expect(asked).toHaveLength(2);
    });
    expect(asked).toEqual([
      "POST /api/v1/client-problems Bearer the-guests-membership",
      "POST /api/v1/client-problems/stranger none",
    ]);
  });

  // A failure that is one client's was told from another's by nothing (the logging drill, 2026-12-01).
  it("reach the core's log with the client the page runs, its build and its script", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // This file runs with no DOM: the page's head is one that names its build and its script.
    const named: Record<string, string> = {
      'meta[name="orpheum-build"]': "v0.8.18",
      'script[type="module"][src^="/assets/index-"][src$="?client"]':
        "/assets/index-B4x_9kQ2.js?client",
    };
    vi.stubGlobal("document", {
      querySelector: (selector: string) => {
        const value = named[selector];
        return value === undefined ? null : { getAttribute: () => value };
      },
    });
    try {
      const heard: Heard[] = [];
      const { api, session } = servedBy({ "POST /client-problems": [204, undefined] }, heard);
      session.signIn("token", { deviceId: 5 });
      sendFailuresToCore(api, { session }, () => "/");
      reportFailure(new TypeError("Failed to fetch"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(heard).toEqual([
        {
          methodAndPath: "POST /client-problems",
          body: {
            message: "TypeError: Failed to fetch",
            page: "/",
            pageBuild: "v0.8.18",
            clientScript: "index-B4x_9kQ2.js",
          },
        },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // A stranger's report holds a code off the server's list, one line of at most 120 characters, the
  // page, and nothing of a player's facts (D590 §3).
  it("go signed out in a stranger's reduced form", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy(
      { "POST /client-problems/stranger": [204, undefined] },
      heard,
    );
    sendFailuresToCore(api, { session }, () => "/");
    const refusal = new ApiProblem({
      code: "authRequired",
      message: `no such account\n${"x".repeat(200)}`,
    });
    reportFailure(refusal, "Orpheum: a request failed", { code: "network", fileId: 17 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const message = `authRequired: no such account ${"x".repeat(200)}`.slice(0, 120);
    expect(heard).toEqual([
      {
        methodAndPath: "POST /client-problems/stranger",
        body: {
          code: "authRequired",
          message,
          page: "/",
        },
      },
    ]);
  });

  // A player's fatal failure reached the log as the viewer's words alone, its code lost (D590 §2).
  it("reach the core's log with a player's failure's code, what failed and its file", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-problems": [204, undefined] }, heard);
    session.signIn("token", { deviceId: 5 });
    sendFailuresToCore(api, { session }, () => "/play/17");
    reportFailure(new Error("the player failed"), "Orpheum: the player failed", {
      code: "cannotMake",
      whatFailed: "networkError fragLoadError status 422",
      fileId: 17,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual([
      {
        methodAndPath: "POST /client-problems",
        body: {
          message: "Error: the player failed",
          page: "/play/17",
          code: "cannotMake",
          whatFailed: "networkError fragLoadError status 422",
          fileId: 17,
        },
      },
    ]);
  });

  // A Fire TV's sign-in submitted on a checkbox's OK (the owner, 2026-10-30): the note of what its
  // keys did is made signed out, and reaches the core's log once signed in.
  it("send a note at the debug level, one made signed out once the page signs in", async () => {
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-problems": [204, undefined] }, heard);
    sendFailuresToCore(api, { session }, () => "/");
    noteForTheLog("a form's OK on a checkbox: keydown Enter/13");
    expect(heard).toEqual([]);
    session.signIn("token", { deviceId: 5 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual([
      {
        methodAndPath: "POST /client-problems",
        body: { message: "a form's OK on a checkbox: keydown Enter/13", page: "/", level: "debug" },
      },
    ]);
  });
});

// The loader's own failures, before any core is reached, reached no log (D591 §1).
describe("a page of Connect's failures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reach Connect's API as a stranger's, and its notes go nowhere", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const sent: { url: string; method: string; body: unknown }[] = [];
    sendFailuresToConnect(
      "https://connect.example/api/client/v1",
      { path: () => "/activate", uncaughtFrom: new EventTarget() },
      async (request) => {
        sent.push({ url: request.url, method: request.method, body: await request.json() });
        return new Response(null, { status: 204 });
      },
    );
    noteForTheLog("a note no one will read");
    reportFailure(new TypeError("Failed to fetch"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual([
      {
        url: "https://connect.example/api/client/v1/client-problems/stranger",
        method: "POST",
        body: { code: "unknown", page: "/activate", message: "TypeError: Failed to fetch" },
      },
    ]);
  });

  // The loader's page heard none of what it did not catch: an error thrown on the sign-in page at
  // the loader's name sent nothing (staging's walk, 2026-11-29).
  it("reach Connect too when the loader's page did not catch them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: unknown[] = [];
    const page = new EventTarget();
    sendFailuresToConnect(
      "https://connect.example/api/client/v1",
      { path: () => "/", uncaughtFrom: page },
      async (request) => {
        sent.push(await request.json());
        return new Response(null, { status: 204 });
      },
    );
    page.dispatchEvent(
      Object.assign(new Event("error"), { error: new RangeError("thrown and not caught") }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual([
      { code: "unknown", page: "/", message: "RangeError: thrown and not caught" },
    ]);
  });
});
