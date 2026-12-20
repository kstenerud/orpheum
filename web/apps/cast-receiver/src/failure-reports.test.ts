// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { Api } from "@orpheum/sdk/client";
import { afterEach, describe, expect, it, vi } from "vitest";

/** An API whose posts are counted, each answered at once. */
function countingApi(): { api: Api; posted: unknown[] } {
  const posted: unknown[] = [];
  const post = (_path: string, init: { body: unknown }): Promise<unknown> => {
    posted.push(init.body);
    return Promise.resolve({});
  };
  // The one method of the API the receiver's reports use, named as the API names it.
  const api = Object.fromEntries([["POST", post]]) as unknown as Api;
  return { api, posted };
}

describe("the receiver's failures", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // A television whose cast failed while it cast by no session said so on its screen alone (the
  // logging drill, 2026-12-01).
  it("met between casts are held, at most heldLinesMost, and sent by the next cast's session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const sdk = await import("@orpheum/sdk/problem");
    const reports = await import("./failure-reports.ts");
    const first = countingApi();
    const stop = reports.reportFailuresThrough(first.api);
    sdk.reportFailure(new Error("during the first cast"));
    stop();
    for (let each = 0; each < reports.heldLinesMost + 2; each += 1) {
      sdk.reportFailure(new Error(`between casts ${String(each)}`));
    }
    expect(first.posted).toHaveLength(1);
    const next = countingApi();
    reports.reportFailuresThrough(next.api);
    expect(next.posted).toHaveLength(reports.heldLinesMost);
    expect(next.posted[0]).toMatchObject({ message: "Error: between casts 0" });
  });
});
