// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import Hls, {
  type LoaderCallbacks,
  type LoaderConfiguration,
  type LoaderContext,
  type LoaderResponse,
  type LoaderStats,
  type RetryConfig,
} from "hls.js";

import { fetchLoader, retryWaitMs, type RequestSetup } from "./fetch-loader.ts";
import type { ProgressingRequest } from "./first-piece.ts";

const noSetup: RequestSetup = {
  headersOf: () => [],
  answered: () => undefined,
  follow: () => undefined,
};

function contextOf(url: string, rest: Partial<LoaderContext> = {}): LoaderContext {
  const context: Partial<LoaderContext> = { url, responseType: "arraybuffer", ...rest };
  return context as LoaderContext;
}

/** A retry by hls.js's policy: up to times retries, waits doubling from 1 s to at most 8 s. */
function retryOf(times: number): RetryConfig {
  return { maxNumRetry: times, retryDelayMs: 1000, maxRetryDelayMs: 8000 };
}

/** A load's config whose policy retries a failed answer by errorRetry and a late one by timeoutRetry. */
function retryingConfigOf(retries: {
  readonly errorRetry?: RetryConfig;
  readonly timeoutRetry?: RetryConfig;
}): LoaderConfiguration {
  return {
    loadPolicy: {
      maxTimeToFirstByteMs: 5000,
      maxLoadTimeMs: 20_000,
      timeoutRetry: retries.timeoutRetry ?? null,
      errorRetry: retries.errorRetry ?? null,
    },
  } as unknown as LoaderConfiguration;
}

function configOf(maxTimeToFirstByteMs: number, maxLoadTimeMs: number): LoaderConfiguration {
  return {
    loadPolicy: {
      maxTimeToFirstByteMs,
      maxLoadTimeMs,
      timeoutRetry: null,
      errorRetry: null,
    },
  } as unknown as LoaderConfiguration;
}

/** What a load told its callbacks. */
interface Said {
  readonly what: string;
  readonly response?: LoaderResponse;
  readonly stats?: LoaderStats;
  readonly code?: number;
}

/** The callbacks a load tells, each heard as what it was told. */
function heard(): {
  readonly callbacks: LoaderCallbacks<LoaderContext>;
  readonly told: Promise<Said>;
} {
  let tell: (said: Said) => void = () => undefined;
  const told = new Promise<Said>((resolve) => {
    tell = resolve;
  });
  return {
    told,
    callbacks: {
      onSuccess: (response, stats) => {
        tell({ what: "success", response, stats });
      },
      onError: (error) => {
        tell({ what: "error", code: error.code });
      },
      onTimeout: (stats) => {
        tell({ what: "timeout", stats });
      },
      onAbort: (stats) => {
        tell({ what: "abort", stats });
      },
    },
  };
}

function loaderOf(send: (request: Request) => Promise<Response>, setup: RequestSetup = noSetup) {
  const Loader = fetchLoader(send, setup);
  return new Loader(Hls.DefaultConfig);
}

describe("hls.js's loads made by a given fetch (the cast receiver over WebRTC)", () => {
  it("makes each load by the given fetch, with the setup's headers, and gives hls.js its bytes", async () => {
    const asked: Request[] = [];
    const loader = loaderOf(
      (request) => {
        asked.push(request);
        return Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
      },
      { ...noSetup, headersOf: () => [["Authorization", "Bearer lab-token"]] },
    );
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/00001.m4s"), configOf(0, 0), callbacks);
    const said = await told;
    expect(said.what).toBe("success");
    expect(new Uint8Array(said.response?.data as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(said.stats?.loaded).toBe(3);
    expect(said.stats?.total).toBe(3);
    expect(said.stats?.loading.end).toBeGreaterThanOrEqual(said.stats?.loading.first ?? Infinity);
    expect(asked[0]?.url).toBe("https://core.example/c/00001.m4s");
    expect(asked[0]?.headers.get("Authorization")).toBe("Bearer lab-token");
  });

  it("gives a playlist as text, and asks a byte range by Range", async () => {
    const asked: Request[] = [];
    const loader = loaderOf((request) => {
      asked.push(request);
      return Promise.resolve(new Response("#EXTM3U\n", { status: 200 }));
    });
    const { callbacks, told } = heard();
    loader.load(
      contextOf("https://core.example/c/master.m3u8", {
        responseType: "text",
        rangeStart: 100,
        rangeEnd: 200,
      }),
      configOf(0, 0),
      callbacks,
    );
    expect((await told).response?.data).toBe("#EXTM3U\n");
    expect(asked[0]?.headers.get("Range")).toBe("bytes=100-199");
  });

  it("tells the answer's status and headers, and its bytes to a follower as they arrive", async () => {
    const answers: [number, string | null][] = [];
    const arrivals: number[] = [];
    const loader = loaderOf(
      () =>
        Promise.resolve(
          new Response(new Uint8Array(5), { status: 200, headers: { "X-Ceiling": "800" } }),
        ),
      {
        headersOf: () => [],
        answered: (status, header) => {
          answers.push([status, header("X-Ceiling")]);
        },
        follow: (request: ProgressingRequest) => {
          request.addEventListener("progress", (event) => {
            arrivals.push(Reflect.get(event, "loaded") as number);
          });
        },
      },
    );
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), callbacks);
    await told;
    expect(answers).toEqual([[200, "800"]]);
    expect(arrivals).toEqual([5]);
  });

  it("takes its chunk's length from the answer's head, before any of its bytes has come", async () => {
    let totalAtHead: number | undefined;
    const answer = new Response(new ReadableStream<Uint8Array>(), {
      status: 200,
      headers: { "Content-Length": "250000" },
    });
    const loader = loaderOf(() => Promise.resolve(answer), {
      ...noSetup,
      answered: () => {
        totalAtHead = loader.stats.total;
      },
    });
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), heard().callbacks);
    await vi.waitFor(() => {
      expect(totalAtHead).toBe(250_000);
    });
    expect(loader.stats.loaded).toBe(0);
    loader.abort();
  });

  it("fails a load the server refuses with its status, as hls.js's own loaders do", async () => {
    const loader = loaderOf(() => Promise.resolve(new Response("no", { status: 404 })));
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), callbacks);
    expect(await told).toMatchObject({ what: "error", code: 404 });
  });

  it("times out a load whose first byte is late, and stops its request", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const loader = loaderOf((request) => {
        signal = request.signal;
        return new Promise(() => undefined);
      });
      const { callbacks, told } = heard();
      loader.load(contextOf("https://core.example/c/1.m4s"), configOf(5000, 20_000), callbacks);
      await vi.advanceTimersByTimeAsync(5000);
      expect((await told).what).toBe("timeout");
      expect(signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells an abort once and nothing after, the answer that comes late unheard", async () => {
    let answer: (response: Response) => void = () => undefined;
    const loader = loaderOf(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const said: string[] = [];
    const { callbacks } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), {
      ...callbacks,
      onSuccess: () => said.push("success"),
      onAbort: () => said.push("abort"),
    });
    loader.abort();
    answer(new Response(new Uint8Array(1), { status: 200 }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(said).toEqual(["abort"]);
  });

  it("says the answer's headers that hold a number, as hls.js's own loader does: a 425's Retry-After, its age", async () => {
    const loader = loaderOf(() =>
      Promise.resolve(
        new Response("being made", {
          status: 425,
          headers: [
            ["Retry-After", "1"],
            ["Age", "12"],
            ["Content-Type", "text/plain"],
          ],
        }),
      ),
    );
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), callbacks);
    expect(await told).toMatchObject({ what: "error", code: 425 });
    expect(loader.getResponseHeader?.("Retry-After")).toBe("1");
    expect(loader.getResponseHeader?.("Content-Type")).toBeNull();
    expect(loader.getCacheAge?.()).toBe(12);
  });

  // hls.js makes a chunk's stats the loader's before it calls load (its fragment loader's
  // "frag.stats = loader.stats"): stats made anew in load left every chunk's at no bytes, and the
  // picture room counting none held (the Chromecast and the Pixel, 2026-12-09).
  it("counts its bytes in the stats it had before the load, which hls.js has made its chunk's", async () => {
    const loader = loaderOf(() =>
      Promise.resolve(new Response(new Uint8Array(1000), { status: 200 })),
    );
    const takenBefore = loader.stats;
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), callbacks);
    const { stats } = await told;
    expect(stats).toBe(takenBefore);
    expect(takenBefore.loaded).toBe(1000);
  });

  it("ends its stats as hls.js's own loader does, with the bandwidth its bytes came at", async () => {
    const loader = loaderOf(() =>
      Promise.resolve(new Response(new Uint8Array(1000), { status: 200 })),
    );
    const { callbacks, told } = heard();
    loader.load(contextOf("https://core.example/c/1.m4s"), configOf(0, 0), callbacks);
    const { stats } = await told;
    expect(stats?.loading.end).toBeGreaterThanOrEqual(stats?.loading.first ?? Number.NaN);
    expect(stats?.loading.first).toBeGreaterThanOrEqual(stats?.loading.start ?? Number.NaN);
    const { first, end } = stats?.loading ?? { first: 0, end: 0 };
    expect(stats?.bwEstimate).toBe((1000 * 8000) / (end - first));
  });

  it("asks again, by its policy, a load the server failed, as hls.js's own loader does", async () => {
    vi.useFakeTimers();
    try {
      const answers = [503, 200];
      const loader = loaderOf(() =>
        Promise.resolve(new Response("x", { status: answers.shift() ?? 500 })),
      );
      const { callbacks, told } = heard();
      const config = retryingConfigOf({ errorRetry: retryOf(1) });
      loader.load(contextOf("https://core.example/c/master.m3u8"), config, callbacks);
      await vi.advanceTimersByTimeAsync(999);
      expect(answers).toEqual([200]);
      await vi.advanceTimersByTimeAsync(1);
      expect(await told).toMatchObject({ what: "success", response: { code: 200 } });
      expect(loader.stats.retry).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks a refusal (4xx) no more, nor a load past its policy's retries", async () => {
    let sent = 0;
    const loader = loaderOf(() => {
      sent += 1;
      return Promise.resolve(new Response("no", { status: 404 }));
    });
    const { callbacks, told } = heard();
    const config = retryingConfigOf({ errorRetry: retryOf(3) });
    loader.load(contextOf("https://core.example/c/master.m3u8"), config, callbacks);
    expect(await told).toMatchObject({ what: "error", code: 404 });
    expect(sent).toBe(1);
    expect(retryWaitMs(retryOf(2), 2, { isTimeout: true })).toBeUndefined();
    expect(retryWaitMs(retryOf(4), 3, { isTimeout: true })).toBe(8000);
  });

  it("asks again, by its policy, a load whose first byte is late, and stops the late one", async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const loader = loaderOf((request) => {
        signals.push(request.signal);
        return signals.length === 1
          ? new Promise(() => undefined)
          : Promise.resolve(new Response("x", { status: 200 }));
      });
      const { callbacks, told } = heard();
      const config = retryingConfigOf({ timeoutRetry: retryOf(1) });
      loader.load(contextOf("https://core.example/c/master.m3u8"), config, callbacks);
      await vi.advanceTimersByTimeAsync(5000);
      expect(signals.map((signal) => signal.aborted)).toEqual([true]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await told).toMatchObject({ what: "success" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells an abort while a failed load waits to be asked again, and asks it no more", async () => {
    vi.useFakeTimers();
    try {
      let sent = 0;
      const loader = loaderOf(() => {
        sent += 1;
        return Promise.resolve(new Response("x", { status: 503 }));
      });
      const { callbacks, told } = heard();
      const config = retryingConfigOf({ errorRetry: retryOf(1) });
      loader.load(contextOf("https://core.example/c/master.m3u8"), config, callbacks);
      await vi.advanceTimersByTimeAsync(500);
      loader.abort();
      await vi.advanceTimersByTimeAsync(5000);
      expect((await told).what).toBe("abort");
      expect(sent).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
