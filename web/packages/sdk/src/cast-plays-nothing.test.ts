// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { castPlaysNothing } from "./cast-plays-nothing.ts";
import { createApi } from "./client.ts";
import { ApiProblem } from "./problem.ts";

/** What the core heard of each request: its method, path, headers and body. */
interface Heard {
  readonly methodAndPath: string;
  readonly headers: Headers;
  readonly body: string;
}

/** A core answering every request with answer, and what it heard. */
function coreAnswering(answer: () => Response): {
  readonly api: ReturnType<typeof createApi>;
  readonly heard: Heard[];
} {
  const heard: Heard[] = [];
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "the-session",
    fetch: async (request) => {
      heard.push({
        methodAndPath: `${request.method} ${new URL(request.url).pathname}`,
        headers: request.headers,
        body: await request.text(),
      });
      return answer();
    },
  });
  return { api, heard };
}

describe("a cast that plays nothing at its film's end (D364 §5)", () => {
  it("is asked of the cast's route with no film, carrying nothing more than its sender gives", async () => {
    const { api, heard } = coreAnswering(() => Response.json({ castId: 9, fileId: 0 }));
    expect(await castPlaysNothing(api, 9)).toMatchObject({ castId: 9, fileId: 0 });
    expect(heard).toHaveLength(1);
    expect(heard[0]?.methodAndPath).toBe("POST /api/v1/me/casts/9/play");
    expect(JSON.parse(heard[0]?.body ?? "")).toEqual({});
    expect(heard[0]?.headers.get("Idempotency-Key")).toBeNull();
    expect(heard[0]?.headers.get("Orpheum-Cast-Memberships")).toBeNull();
  });

  it("carries the sending tab's memberships and a click's key where its page gives them", async () => {
    const { api, heard } = coreAnswering(() => Response.json({ castId: 9, fileId: 0 }));
    await castPlaysNothing(api, 9, {
      header: { "Orpheum-Cast-Memberships": "9:4:secret" },
      headers: { "Idempotency-Key": "click-1" },
    });
    expect(heard[0]?.headers.get("Idempotency-Key")).toBe("click-1");
    expect(heard[0]?.headers.get("Orpheum-Cast-Memberships")).toBe("9:4:secret");
  });

  it("throws the core's refusal, for its page to end the cast or note it", async () => {
    const { api } = coreAnswering(() =>
      Response.json({ error: { code: "notFound", message: "gone" } }, { status: 404 }),
    );
    await expect(castPlaysNothing(api, 9)).rejects.toBeInstanceOf(ApiProblem);
  });
});
