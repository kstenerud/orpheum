// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { getTimeoutMs } from "./client-answers.ts";
import { createApi } from "./client.ts";

afterEach(() => {
  vi.useRealTimers();
});

/** JSON's answer, tagged by etag when one is given. */
function json(body: unknown, etag?: string): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (etag !== undefined) {
    headers.set("ETag", etag);
  }
  return new Response(JSON.stringify(body), {
    status: 200,
    headers,
  });
}

/** A client whose server answers each request by answer, and the requests it was sent. */
function clientOf(answer: (request: Request, index: number) => Promise<Response>): {
  readonly api: ReturnType<typeof createApi>;
  readonly sent: Request[];
} {
  const sent: Request[] = [];
  const api = createApi({
    origin: "http://orpheum.test",
    getToken: () => "token",
    fetch: (request) => {
      sent.push(request);
      return answer(request, sent.length - 1);
    },
  });
  return { api, sent };
}

/** A server that never answers: the request fails only as fetch's does, once its signal aborts. */
function stalled(request: Request): Promise<Response> {
  return new Promise((_resolve, reject) => {
    if (request.signal.aborted) {
      reject(request.signal.reason as Error);
    }
    request.signal.addEventListener("abort", () => {
      reject(request.signal.reason as Error);
    });
  });
}

describe("the API client's answers (D891 §3)", () => {
  it("revalidates a GET by the ETag of the answer it had, and reads a 304 as that very answer", async () => {
    const { api, sent } = clientOf((_request, index) =>
      Promise.resolve(
        index === 0 ? json({ name: "first" }, '"a"') : new Response(null, { status: 304 }),
      ),
    );
    const first = await api.GET("/me");
    const again = await api.GET("/me");
    expect(sent.map((each) => each.headers.get("If-None-Match"))).toEqual([null, '"a"']);
    expect(again.response.status).toBe(200);
    expect(again.data).toBe(first.data);
    expect(again.data).toEqual({ name: "first" });
  });

  it("reads a changed answer as new, and keeps none without an ETag", async () => {
    const answers = [json({ n: 1 }, '"a"'), json({ n: 2 }, '"b"'), json({ n: 3 }), json({ n: 4 })];
    const { api, sent } = clientOf((_request, index) => Promise.resolve(answers[index]!));
    expect((await api.GET("/me")).data).toEqual({ n: 1 });
    expect((await api.GET("/me")).data).toEqual({ n: 2 });
    expect((await api.GET("/me")).data).toEqual({ n: 3 });
    await api.GET("/me");
    expect(sent.map((each) => each.headers.get("If-None-Match"))).toEqual([
      null,
      '"a"',
      '"b"',
      null,
    ]);
  });

  it("sends a GET once more when it fails to arrive, and a POST with no Idempotency-Key never", async () => {
    const { api, sent } = clientOf((_request, index) =>
      index % 2 === 0
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve(json({})),
    );
    expect((await api.GET("/me")).response.status).toBe(200);
    expect(sent.map((each) => each.method)).toEqual(["GET", "GET"]);
    await expect(api.POST("/together/leave")).rejects.toThrow("Failed to fetch");
    expect(sent.map((each) => each.method)).toEqual(["GET", "GET", "POST"]);
  });

  it("sends a POST with an Idempotency-Key once more, its body and key with it", async () => {
    const bodies: string[] = [];
    const { api, sent } = clientOf(async (request, index) => {
      bodies.push(await request.text());
      if (index === 0) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(null, { status: 204 });
    });
    await api.POST("/together/leave", { headers: { "Idempotency-Key": "k1" } });
    expect(sent.map((each) => each.headers.get("Idempotency-Key"))).toEqual(["k1", "k1"]);
    expect(bodies[0]).toBe(bodies[1]);
  });

  it("never sends again a POST the transport heard nothing back for, the server perhaps at it still", async () => {
    const { api, sent } = clientOf(() => Promise.reject(new Error("nothing came")));
    await expect(
      api.POST("/together/leave", { headers: { "Idempotency-Key": "k1" } }),
    ).rejects.toThrow("nothing came");
    expect(sent).toHaveLength(1);
  });

  it("gives a GET that does not answer up after its timeout, and asks once more; only once", async () => {
    vi.useFakeTimers();
    const { api, sent } = clientOf(stalled);
    const read = api.GET("/me");
    const failed = expect(read).rejects.toThrow("did not answer in time");
    await vi.advanceTimersByTimeAsync(getTimeoutMs);
    expect(sent).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(getTimeoutMs);
    await failed;
    expect(sent).toHaveLength(2);
  });

  it("never sends again a GET its caller gave up", async () => {
    const caller = new AbortController();
    const { api, sent } = clientOf(stalled);
    const read = api.GET("/me", { signal: caller.signal });
    caller.abort(new DOMException("gone", "AbortError"));
    await expect(read).rejects.toThrow("gone");
    expect(sent).toHaveLength(1);
  });
});
