// SPDX-License-Identifier: MPL-2.0

import { createApi } from "@orpheum/sdk/client";
import { describe, expect, it, vi } from "vitest";

import { filmMovesOf } from "./film-moves.ts";

/** An API whose core answers every request by status, each request noted in asked. */
function apiAnswering(status: number, asked: string[]): ReturnType<typeof createApi> {
  return createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: (request) => {
      asked.push(`${request.method} ${new URL(request.url).pathname}`);
      return Promise.resolve(
        status === 200
          ? Response.json({ castId: 4 })
          : Response.json({ code: "notFound", message: "nothing plays before it" }, { status }),
      );
    },
  });
}

// The owner, 2026-12-25: Android's cast controls had no next and previous over a series (D858).
describe("the Cast platform's ⏮ and ⏭ on a Chromecast's cast", () => {
  it("move the cast on or back at the core, each only where it can go that way", async () => {
    const asked: string[] = [];
    const api = apiAnswering(200, asked);
    const both = filmMovesOf({ hasNext: true, hasPrevious: true }, () => 4, {
      api,
      note: () => undefined,
    });
    both.next?.();
    both.previous?.();
    await vi.waitFor(() => {
      expect(asked).toEqual(["POST /api/v1/me/casts/4/next", "POST /api/v1/me/casts/4/previous"]);
    });
    const onlyOn = filmMovesOf({ hasNext: true, hasPrevious: false }, () => 4, {
      api,
      note: () => undefined,
    });
    expect(onlyOn.next).toBeDefined();
    expect(onlyOn.previous).toBeUndefined();
  });

  it("move nothing with no cast taken, and note a move the core refuses", async () => {
    const asked: string[] = [];
    const notes: string[] = [];
    const taken: { castId?: number } = {};
    const moves = filmMovesOf({ hasNext: true, hasPrevious: true }, () => taken.castId, {
      api: apiAnswering(404, asked),
      note: (line) => notes.push(line),
    });
    moves.next?.();
    expect(asked).toEqual([]);
    taken.castId = 4;
    moves.previous?.();
    await vi.waitFor(() => {
      expect(notes.at(-1)).toMatch(/^could not move the cast to the previous episode: /u);
    });
    expect(asked).toEqual(["POST /api/v1/me/casts/4/previous"]);
  });
});
