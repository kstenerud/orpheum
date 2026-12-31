// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { Api } from "@orpheum/sdk/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** An API whose uploads are recorded, each answered at once by answer's status. */
function recordingApi(answer = 204): {
  api: Api;
  posted: { body: unknown; key: string | undefined }[];
} {
  const posted: { body: unknown; key: string | undefined }[] = [];
  const post = (
    _path: string,
    init: { body: unknown; headers?: Record<string, string> },
  ): Promise<unknown> => {
    posted.push({ body: init.body, key: init.headers?.["Idempotency-Key"] });
    return Promise.resolve({ response: { ok: answer < 300, status: answer } });
  };
  // The one method of the API the receiver's reports use, named as the API names it.
  const api = Object.fromEntries([["POST", post]]) as unknown as Api;
  return { api, posted };
}

/** The messages of the entries an upload carried. */
function messagesOf(upload: { body: unknown } | undefined): unknown[] {
  const entries: unknown = Reflect.get(Object(upload?.body), "entries");
  return Array.isArray(entries)
    ? entries.map((entry: unknown): unknown => Reflect.get(Object(entry), "message"))
    : [];
}

describe("the receiver's failures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // The receiver sent each failure in a request of its own, and held those met between casts in
  // memory alone (D590 §4); it keeps them and uploads them as the web client does (D901 §5).
  it("met between casts wait in storage and are uploaded by the next cast's session every 30 s", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sdk = await import("@orpheum/sdk/problem");
    const { uploadEveryMs } = await import("@orpheum/sdk/log-archive");
    const reports = await import("./failure-reports.ts");
    const first = recordingApi();
    const stop = reports.reportFailuresThrough(first.api);
    sdk.reportFailure(new Error("during the first cast"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(first.posted.map(messagesOf)).toEqual([["Error: during the first cast"]]);
    stop();
    sdk.reportFailure(new Error("between casts"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs * 2);
    expect(first.posted).toHaveLength(1);
    const next = recordingApi();
    reports.reportFailuresThrough(next.api);
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    expect(next.posted.map(messagesOf)).toEqual([["Error: between casts"]]);
  });

  // An upload lost to a television's dropped connection lost its failures with it (D901 §3).
  it("are kept when an upload fails and sent again under the same key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sdk = await import("@orpheum/sdk/problem");
    const { uploadEveryMs } = await import("@orpheum/sdk/log-archive");
    const reports = await import("./failure-reports.ts");
    const failing = recordingApi(503);
    const stop = reports.reportFailuresThrough(failing.api);
    sdk.reportFailure(new Error("kept"));
    await vi.advanceTimersByTimeAsync(uploadEveryMs);
    stop();
    const taking = recordingApi();
    reports.reportFailuresThrough(taking.api);
    await vi.advanceTimersByTimeAsync(uploadEveryMs * 2);
    expect(taking.posted.map(messagesOf)).toEqual([["Error: kept"]]);
    expect(taking.posted[0]?.key).toBe(failing.posted[0]?.key);
    expect(taking.posted[0]?.key).toEqual(expect.any(String));
  });
});
