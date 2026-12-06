// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { chunkMade } from "./chunk-made.ts";
import { ApiProblem } from "./problem.ts";

const chunkUrl = "https://core.test/api/v1/bytes/media/chunks/t/q700k432p/00001.m4s";

/** Asks chunkMade with fetch answering status, and what it was asked with. */
async function asked(status: number): Promise<{ made: Promise<string>; request: Request }> {
  const requests: Request[] = [];
  const made = chunkMade(chunkUrl, {
    headers: [
      ["Authorization", "Bearer m"],
      ["Orpheum-Sought", "true"],
    ],
    signal: new AbortController().signal,
    fetch: (request) => {
      requests.push(request);
      return Promise.resolve(
        new Response(status === 200 ? null : "{}", {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );
    },
  });
  await Promise.resolve();
  const [request] = requests;
  if (request === undefined) {
    throw new Error("chunkMade sent nothing");
  }
  return { made, request };
}

describe("a wait for a chunk being made (D625 §2)", () => {
  it("is a HEAD of the chunk with its GET's headers, made once the core answers its head", async () => {
    const { made, request } = await asked(200);
    expect(request.method).toBe("HEAD");
    expect(request.url).toBe(chunkUrl);
    expect(request.credentials).toBe("same-origin");
    expect(request.headers.get("Authorization")).toBe("Bearer m");
    expect(request.headers.get("Orpheum-Sought")).toBe("true");
    await expect(made).resolves.toBe("made");
  });

  it("is not made yet where the core's hold ran out first (425)", async () => {
    await expect((await asked(425)).made).resolves.toBe("notYet");
  });

  it("throws any other answer as its problem", async () => {
    await expect((await asked(502)).made).rejects.toBeInstanceOf(ApiProblem);
  });
});
