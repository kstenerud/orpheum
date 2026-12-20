// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { apiPrefix } from "@orpheum/sdk/client";
import { compatPath, type CompatResult } from "@orpheum/sdk/compat";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import { coreProtocolVersion } from "@orpheum/sdk/together";
import { describe, expect, it } from "vitest";

import {
  apiMajor,
  askCoreCompat,
  compatWaitMs,
  loaderSpeaks,
  ownOriginSpeaks,
  startedUnlessRefused,
  type CompatTimers,
} from "./compat-asked.ts";
import { loaderMajor } from "./loader-interface.ts";

/** A core answering the question with verdict, keeping what it was asked. */
function coreAnswering(verdict: string, asked: URL[] = []): FetchRequest {
  return (request) => {
    asked.push(new URL(request.url));
    return Promise.resolve(
      Response.json({
        compat: 1,
        role: "core",
        release: "v9.9.9",
        speaks: {},
        verdict,
        words: `the core's words for ${verdict}`,
        recover: "",
      }),
    );
  };
}

/** Timers that never fire but when fire is called. */
function heldTimers(): CompatTimers & { readonly fire: () => void; readonly waits: number[] } {
  let run: (() => void) | undefined;
  const waits: number[] = [];
  return {
    setTimeout: (given, ms) => {
      run = given;
      waits.push(ms);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: () => {
      run = undefined;
    },
    fire: () => {
      run?.();
    },
    waits,
  };
}

/** The core's answer over send, as the client on its own origin asks it. */
async function ownOriginAsks(send: FetchRequest): Promise<CompatResult> {
  return await askCoreCompat(
    send,
    { role: "web-client", name: "orpheum-web", speaks: ownOriginSpeaks, page: document },
    heldTimers(),
  );
}

describe("asking the core whether it works with this page (D586 §6)", () => {
  it("says what the loader and the core's own client speak of it, the API's major its prefix's", async () => {
    expect(apiPrefix).toBe(`/api/v${String(apiMajor)}`);
    expect(loaderSpeaks).toEqual({ loader: [loaderMajor, loaderMajor], api: [apiMajor, apiMajor] });
    expect(ownOriginSpeaks).toEqual({
      api: [apiMajor, apiMajor],
      protocol: [coreProtocolVersion, coreProtocolVersion],
    });
    const asked: URL[] = [];
    const answer = await askCoreCompat(
      coreAnswering("ok", asked),
      { role: "loader", name: "orpheum-loader", speaks: loaderSpeaks, page: document },
      heldTimers(),
    );
    expect(answer.kind).toBe("answered");
    expect(asked.map((url) => url.pathname)).toEqual([compatPath]);
    expect(asked[0]?.searchParams.get("role")).toBe("loader");
    expect(asked[0]?.searchParams.get("name")).toBe("orpheum-loader");
    expect(asked[0]?.searchParams.get("speaks")).toContain(
      `loader:${String(loaderMajor)}-${String(loaderMajor)}`,
    );
  });

  it("goes on without an answer that does not come in time, as from a core too old to answer", async () => {
    const timers = heldTimers();
    const never: FetchRequest = (request) =>
      new Promise((_resolve, reject) => {
        request.signal.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      });
    const asked = askCoreCompat(
      never,
      { role: "web-client", name: "orpheum-web", speaks: ownOriginSpeaks, page: document },
      timers,
    );
    expect(timers.waits).toEqual([compatWaitMs]);
    timers.fire();
    expect((await asked).kind).toBe("couldNotAsk");
  });
});

describe("the client on the core's own origin, which asks before its first API call", () => {
  /** What starting came to, given the answer. */
  async function startedGiven(asked: Promise<CompatResult>): Promise<string[]> {
    const did: string[] = [];
    await startedUnlessRefused(asked, {
      start: () => did.push("started"),
      refused: (answer) => did.push(`refused: ${answer.words}`),
      failed: (problem) => did.push(`failed: ${String(problem)}`),
    });
    return did;
  }

  it("is refused, in the core's words, only when the answer names a side too old", async () => {
    expect(await startedGiven(ownOriginAsks(coreAnswering("askerTooOld")))).toEqual([
      "refused: the core's words for askerTooOld",
    ]);
    expect(await startedGiven(ownOriginAsks(coreAnswering("answererTooOld")))).toEqual([
      "refused: the core's words for answererTooOld",
    ]);
    expect(await startedGiven(ownOriginAsks(coreAnswering("ok")))).toEqual(["started"]);
    expect(await startedGiven(ownOriginAsks(coreAnswering("unknown")))).toEqual(["started"]);
  });

  it("starts as before where the core could not be asked: offline, or a core too old to answer", async () => {
    const offline: FetchRequest = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await startedGiven(ownOriginAsks(offline))).toEqual(["started"]);
    const older: FetchRequest = () => Promise.resolve(new Response("not found", { status: 404 }));
    expect(await startedGiven(ownOriginAsks(older))).toEqual(["started"]);
  });

  it("says a failure as it starts, which comes after the page's own start returned", async () => {
    const did: string[] = [];
    await startedUnlessRefused(ownOriginAsks(coreAnswering("ok")), {
      start: () => {
        throw new Error("drawn wrong");
      },
      refused: () => did.push("refused"),
      failed: (problem) => did.push(`failed: ${String(problem)}`),
    });
    expect(did).toEqual(["failed: Error: drawn wrong"]);
  });
});
