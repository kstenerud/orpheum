// SPDX-License-Identifier: MPL-2.0

import { createApi } from "@orpheum/sdk/client";
import { entriesWaitingKey, keepLogEntry, uploadEveryMs } from "@orpheum/sdk/log-archive";
import { ApiProblem, noteForTheLog, reportFailure } from "@orpheum/sdk/problem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendFailuresToConnect, sendFailuresToCore } from "./failure-reports.ts";
import { createSession } from "./session.ts";
import { heldStorage } from "./test-data-cap.ts";
import { failOnUnexpectedRequests, servedBy, type Heard } from "./test-dom.tsx";

/** The device's clock as the tests set it: each entry was met at it. */
const nowMs = 1_767_225_600_000;

/** An upload of entries, each met at nowMs unless it says when, as the core is sent it. */
function archiveOf(...entries: Record<string, unknown>[]): Heard {
  return {
    methodAndPath: "POST /client-log-archives",
    body: { entries: entries.map((entry) => ({ metAtMs: nowMs, ...entry })) },
  };
}

/** An API at a core whose answers are answers in turn, the last repeated, each request recorded. */
function recordingApi(...answers: number[]): {
  api: ReturnType<typeof createApi>;
  asked: { line: string; key: string | null; body: string }[];
} {
  const asked: { line: string; key: string | null; body: string }[] = [];
  const api = createApi({
    origin: "https://core.example",
    getToken: () => undefined,
    fetch: async (request) => {
      const line = `${request.method} ${new URL(request.url).pathname} ${request.headers.get("Authorization") ?? "none"}`;
      asked.push({ line, key: request.headers.get("Idempotency-Key"), body: await request.text() });
      const status = answers.length > 1 ? answers.shift() : answers[0];
      return new Response(null, { status: status ?? 204 });
    },
  });
  return { api, asked };
}

describe("the page's failures", () => {
  const stops: (() => void)[] = [];
  let kept: ReturnType<typeof heldStorage>;

  beforeEach(() => {
    vi.useFakeTimers({ now: nowMs });
    // This file runs with no DOM: the browser's storage is one in memory.
    kept = heldStorage();
    vi.stubGlobal("window", { localStorage: kept.storage() });
  });

  afterEach(() => {
    for (const stop of stops.splice(0)) {
      stop();
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // This file never mounts, so it owns the check unmount() would otherwise do for it (finding 2,
    // test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
    failOnUnexpectedRequests();
  });

  /** sendFailuresToCore, stopped after the test. */
  function sendToCore(...given: Parameters<typeof sendFailuresToCore>): void {
    stops.push(sendFailuresToCore(...given));
  }

  // The sign-in page's and setup's failures reached no log (D590 §3); they wait for a session now,
  // with no stranger's report of their own (D901 §4).
  it("reach the core's log with the page's path, signed out once the page signs in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-log-archives": [204, undefined] }, heard);
    sendToCore(api, { session }, () => "/play/17");
    reportFailure(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs * 2);
    expect(heard).toEqual([]);
    session.signIn("token", { deviceId: 5 });
    reportFailure(new RangeError("a second"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([
      archiveOf(
        { message: "TypeError: Failed to fetch", page: "/play/17" },
        { message: "RangeError: a second", page: "/play/17", metAtMs: nowMs + uploadEveryMs * 2 },
      ),
    ]);
    expect(kept.held.has(entriesWaitingKey)).toBe(false);
  });

  // A Watch Together guest by link alone holds no session: their failures went to the stranger's
  // route, not as a signed-in page's do (D590 §3; the logging proposal's E2).
  it("reach the core's log by the guest's membership where the browser keeps one and no session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { api, asked } = recordingApi(204);
    let credential: string | undefined = "the-guests-membership";
    const membership = (): string | undefined => credential;
    sendToCore(api, { session: createSession(undefined), membership }, () => "/together/3");
    reportFailure(new Error("the player failed: decode"), "a test", { code: "decode", fileId: 7 });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    credential = undefined;
    reportFailure(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(asked.map(({ line }) => line)).toEqual([
      "POST /api/v1/client-log-archives Bearer the-guests-membership",
    ]);
    expect(asked[0]?.body).toContain('"code":"decode"');
  });

  // An upload whose answer was lost was sent again as a new one, its entries logged twice, or not
  // at all (D901 §3, D244 §4).
  it("are kept when an upload fails, sent again under the same key, and removed once taken", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { api, asked } = recordingApi(503, 204);
    const session = createSession(undefined);
    session.signIn("token", { deviceId: 5 });
    sendToCore(api, { session }, () => "/");
    reportFailure(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(asked).toHaveLength(1);
    expect(kept.held.has(entriesWaitingKey)).toBe(true);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(asked).toHaveLength(2);
    expect(asked[1]?.key).toBe(asked[0]?.key);
    expect(asked[1]?.body).toBe(asked[0]?.body);
    expect(kept.held.has(entriesWaitingKey)).toBe(false);
  });

  // A page that closed before its upload lost what it met (D901 §3).
  it("met by the page before it loaded again are uploaded by the page that follows", async () => {
    const { api, asked } = recordingApi(204);
    const storage = kept.storage();
    keepLogEntry(storage, { message: "met before the reload", page: "/" }, nowMs - 5_000);
    const session = createSession(undefined);
    session.signIn("token", { deviceId: 5 });
    sendToCore(api, { session }, () => "/");
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(asked.map(({ body }) => JSON.parse(body) as unknown)).toEqual([
      { entries: [{ message: "met before the reload", page: "/", metAtMs: nowMs - 5_000 }] },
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
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-log-archives": [204, undefined] }, heard);
    session.signIn("token", { deviceId: 5 });
    sendToCore(api, { session }, () => "/");
    reportFailure(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([
      archiveOf({
        message: "TypeError: Failed to fetch",
        page: "/",
        pageBuild: "v0.8.18",
        clientScript: "index-B4x_9kQ2.js",
      }),
    ]);
  });

  // A stranger's report went at once, in a reduced form (D590 §3); now a signed-out page sends
  // nothing of its own, and its entries wait in full for a session (D901 §4).
  it("send no stranger's report signed out, and wait in full for a session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-log-archives": [204, undefined] }, heard);
    sendToCore(api, { session }, () => "/");
    const refusal = new ApiProblem({ code: "authRequired", message: "no such account" });
    reportFailure(refusal, "Orpheum: a request failed", { code: "network", fileId: 17 });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([]);
    expect(kept.held.get(entriesWaitingKey)).toContain('"fileId":17');
    session.signIn("token", { deviceId: 5 });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([
      archiveOf({
        message: "authRequired: no such account",
        page: "/",
        code: "network",
        fileId: 17,
        problemCode: "authRequired",
      }),
    ]);
  });

  // A player's fatal failure reached the log as the viewer's words alone, its code lost (D590 §2).
  it("reach the core's log with a player's failure's code, what failed and its file", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-log-archives": [204, undefined] }, heard);
    session.signIn("token", { deviceId: 5 });
    sendToCore(api, { session }, () => "/play/17");
    reportFailure(new Error("the player failed"), "Orpheum: the player failed", {
      code: "cannotMake",
      whatFailed: "networkError fragLoadError status 422",
      fileId: 17,
    });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([
      archiveOf({
        message: "Error: the player failed",
        page: "/play/17",
        code: "cannotMake",
        whatFailed: "networkError fragLoadError status 422",
        fileId: 17,
      }),
    ]);
  });

  // A Fire TV's sign-in submitted on a checkbox's OK (the owner, 2026-10-30): the note of what its
  // keys did is made signed out, and reaches the core's log once signed in.
  it("send a note at the debug level, one made signed out once the page signs in", async () => {
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const heard: Heard[] = [];
    const { api, session } = servedBy({ "POST /client-log-archives": [204, undefined] }, heard);
    sendToCore(api, { session }, () => "/");
    noteForTheLog("a form's OK on a checkbox: keydown Enter/13");
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([]);
    session.signIn("token", { deviceId: 5 });
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(heard).toEqual([
      archiveOf({
        message: "a form's OK on a checkbox: keydown Enter/13",
        page: "/",
        level: "debug",
      }),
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
