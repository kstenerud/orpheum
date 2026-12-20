// SPDX-License-Identifier: MPL-2.0

/**
 * hls.js's loads made by a fetch the page is given, not by XMLHttpRequest: a page that reaches its
 * core over a transport of its own, the lab's cast receiver over WebRTC (plans/tv-device-tests.md),
 * where no service worker carries the requests the browser makes (the 11-05 batch's item 10), and a
 * page under a discovery's loader, whose worker would only ask the page for each load again, sent
 * once the page's code runs (D627 §4). hls.js calls the browser's fetch itself in its fetch loader,
 * so it cannot be handed another. A load here is timed, retried and measured as hls.js's own
 * XMLHttpRequest loader does it, so its stalls, give-ups and choice of quality read it alike.
 */

import { LoadStats } from "hls.js";
import type {
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderResponse,
  LoaderStats,
  RetryConfig,
} from "hls.js";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import type { ProgressingRequest } from "./first-piece.ts";
import { bodyOf } from "./response-body.ts";
import type { LoaderClass } from "./link-shaping.ts";

/** What each of a playback's requests carries, and who hears of its answer and its arrival. */
export interface RequestSetup {
  /** The headers each request carries. */
  readonly headersOf: () => readonly (readonly [string, string])[];
  /** Told the answer's status and headers, before its body. */
  readonly answered: (status: number, header: (name: string) => string | null) => void;
  /** Told of the load of url beginning, on a request whose progress events say its bytes. */
  readonly follow: (request: ProgressingRequest, url: string) => void;
}

/** A wait of ms as a timer can be set: none for a policy's 0 or infinity, which say no limit. */
function isLimit(ms: number): boolean {
  return Number.isFinite(ms) && ms > 0;
}

/** The bytes a Content-Length says, undefined where it says none or nonsense. */
function lengthSaid(header: string | null): number | undefined {
  const said = header?.trim() ?? "";
  return /^\d+$/u.test(said) ? Number(said) : undefined;
}

/**
 * The class of hls.js loader that makes each load by send, its request carrying setup's headers and
 * a Range for a byte range, and its stats timed by performance.now(), hls.js's clock: a load past
 * its policy's wait for the first byte, or for the whole, times out, as hls.js's own loaders do.
 */
export function fetchLoader(send: FetchRequest, setup: RequestSetup): LoaderClass {
  // hls.js constructs each loader with its config, which this one needs none of.
  return class extends FetchLoader {
    constructor() {
      super(send, setup);
    }
  };
}

/** Whether hls.js asks again a load answered status: a 4xx is the asker's, none (0) only offline. */
function isRetriedStatus(status: number): boolean {
  return status === 0 ? !globalThis.navigator.onLine : status < 400 || status > 499;
}

/** A load that failed: whether by its wait running out, and what answered it, where something did. */
interface Failure {
  readonly isTimeout: boolean;
  readonly response?: LoaderResponse;
}

/**
 * The wait in ms before a load that failed times is made again by its policy's retry, undefined
 * where it is not: as hls.js's own loaders decide it (its error-helper's shouldRetry and
 * getRetryDelay, which it does not export). hls.js leaves a chunk's and a level's retries to its
 * error controller and hands their loads none; a master playlist's it leaves to its loader.
 */
export function retryWaitMs(
  retry: RetryConfig | null,
  times: number,
  failure: Failure,
): number | undefined {
  if (retry === null) {
    return undefined;
  }
  const { isTimeout, response } = failure;
  const isRetried =
    times < retry.maxNumRetry && (isTimeout || isRetriedStatus(response?.code ?? Number.NaN));
  const should = retry.shouldRetry?.(retry, times, isTimeout, response, isRetried) ?? isRetried;
  if (!should) {
    return undefined;
  }
  const backoff = retry.backoff === "linear" ? 1 : 2 ** times;
  return Math.min(backoff * retry.retryDelayMs, retry.maxRetryDelayMs);
}

/** A header's value as hls.js's own loader gives it: only a number's, null for any other. */
function numberHeaderOf(answer: Response | undefined, name: string): string | null {
  const value = answer?.headers.get(name)?.trim() ?? "";
  return /^[\d.]+$/u.test(value) ? value : null;
}

/** A load made by send, as fetchLoader's class makes each. */
class FetchLoader implements Loader<LoaderContext> {
  context: LoaderContext | null = null;
  stats: LoaderStats = new LoadStats();
  readonly #send: FetchRequest;
  readonly #setup: RequestSetup;
  #config: LoaderConfiguration | undefined;
  #stopping: AbortController | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #callbacks: LoaderCallbacks<LoaderContext> | undefined;
  /** The answer whose head came, for its headers; undefined before. */
  #answer: Response | undefined;

  constructor(send: FetchRequest, setup: RequestSetup) {
    this.#send = send;
    this.#setup = setup;
  }

  load(
    context: LoaderContext,
    config: LoaderConfiguration,
    callbacks: LoaderCallbacks<LoaderContext>,
  ): void {
    this.context = context;
    this.#config = config;
    this.#callbacks = callbacks;
    // Its stats stay the ones it was made with: hls.js has made them its chunk's before this call.
    this.stats.loading.start = performance.now();
    this.#attempt(context, config);
  }

  abort(): void {
    const callbacks = this.#callbacks;
    if (this.#stop() && this.context !== null) {
      this.stats.aborted = true;
      callbacks?.onAbort?.(this.stats, this.context, null);
    }
  }

  destroy(): void {
    this.#stop();
    this.#callbacks = undefined;
    this.#answer = undefined;
    this.context = null;
  }

  getResponseHeader(name: string): string | null {
    return numberHeaderOf(this.#answer, name);
  }

  getCacheAge(): number | null {
    const age = numberHeaderOf(this.#answer, "Age");
    return age === null ? null : Number.parseFloat(age);
  }

  /** Makes the load, again where a retry does, as hls.js's own loader does each time. */
  #attempt(context: LoaderContext, config: LoaderConfiguration): void {
    const stopping = new AbortController();
    this.#stopping = stopping;
    this.#answer = undefined;
    this.stats.loading.first = 0;
    this.stats.loaded = 0;
    const { maxTimeToFirstByteMs, maxLoadTimeMs } = config.loadPolicy;
    this.#timeOutAfter(isLimit(maxTimeToFirstByteMs) ? maxTimeToFirstByteMs : maxLoadTimeMs);
    void this.#run(context, stopping, maxLoadTimeMs);
  }

  /** Stops the load on its way, or its wait to be made again, if one is; whether one was. */
  #stop(): boolean {
    clearTimeout(this.#timer);
    const stopping = this.#stopping;
    this.#stopping = undefined;
    stopping?.abort();
    return stopping !== undefined;
  }

  /** Times the load out after ms from now, none for no limit; one its policy retries is made again. */
  #timeOutAfter(ms: number): void {
    clearTimeout(this.#timer);
    if (!isLimit(ms)) {
      return;
    }
    this.#timer = setTimeout(() => {
      if (this.#retried(this.#config?.loadPolicy.timeoutRetry ?? null, { isTimeout: true })) {
        return;
      }
      const callbacks = this.#callbacks;
      if (this.#stop() && this.context !== null) {
        callbacks?.onTimeout(this.stats, this.context, null);
      }
    }, ms);
  }

  /**
   * Whether the load that failed is made again by retry, its policy's for the failure: if so, it is
   * stopped and made again after the retry's wait, its stats counting it, as hls.js's own loader does.
   */
  #retried(retry: RetryConfig | null, failure: Failure): boolean {
    const waitMs = retryWaitMs(retry, this.stats.retry, failure);
    const { context } = this;
    const config = this.#config;
    if (waitMs === undefined || context === null || config === undefined) {
      return false;
    }
    this.stats.retry += 1;
    this.#stop();
    const waiting = new AbortController(); // what an abort stops while the load waits
    this.#stopping = waiting;
    this.#timer = setTimeout(() => {
      if (this.#stopping === waiting) {
        this.#attempt(context, config);
      }
    }, waitMs);
    return true;
  }

  async #run(
    context: LoaderContext,
    stopping: AbortController,
    maxLoadTimeMs: number,
  ): Promise<void> {
    const progress = new EventTarget();
    this.#setup.follow(progress, context.url);
    try {
      const answer = await this.#send(this.#requestOf(context, stopping));
      this.#headCame(answer, stopping, maxLoadTimeMs);
      if (!answer.ok) {
        const failed = { code: answer.status, text: answer.statusText };
        const response = { url: context.url, code: answer.status };
        this.#failed(stopping, response, (told) => {
          told.onError(failed, context, answer, this.stats);
        });
        return;
      }
      await this.#bodyOf(answer, { context, stopping, progress });
    } catch (error) {
      this.#failed(stopping, { url: context.url, code: 0 }, (told) => {
        told.onError({ code: 0, text: String(error) }, context, null, this.stats);
      });
    }
  }

  /** The request of context's load: setup's headers, and a Range for a byte range. */
  #requestOf(context: LoaderContext, stopping: AbortController): Request {
    const headers = new Headers(
      this.#setup.headersOf().map(([name, value]): [string, string] => [name, value]),
    );
    if (context.rangeEnd !== undefined && context.rangeEnd > 0) {
      headers.set(
        "Range",
        `bytes=${String(context.rangeStart ?? 0)}-${String(context.rangeEnd - 1)}`,
      );
    }
    return new Request(context.url, { headers, signal: stopping.signal });
  }

  /** Takes answer's head, the load's first byte, unless the load was stopped first. */
  #headCame(answer: Response, stopping: AbortController, maxLoadTimeMs: number): void {
    if (this.#stopping !== stopping) {
      return;
    }
    const { stats } = this;
    this.#answer = answer;
    stats.loading.first = Math.max(performance.now(), stats.loading.start);
    // Its length as its head says it, as hls.js's own fetch loader takes it: a wait for data
    // reads how much of its chunk has come against it (link-wait.ts), before any byte has.
    stats.total = lengthSaid(answer.headers.get("Content-Length")) ?? stats.total;
    this.#timeOutAfter(maxLoadTimeMs - (stats.loading.first - stats.loading.start));
    this.#setup.answered(answer.status, (name) => answer.headers.get(name));
  }

  /**
   * Reads answer's body, told to a follower as it comes, and gives it hls.js, its stats ended as
   * hls.js's own loader ends them (its bandwidth estimate among them).
   */
  async #bodyOf(
    answer: Response,
    load: {
      readonly context: LoaderContext;
      readonly stopping: AbortController;
      readonly progress: EventTarget;
    },
  ): Promise<void> {
    const { context, stopping, progress } = load;
    const { stats } = this;
    const body = await bodyOf(answer, (loaded) => {
      stats.loaded = loaded;
      // An Event saying its loaded, as first-piece reads it: Node, where tests run, has no ProgressEvent.
      progress.dispatchEvent(Object.assign(new Event("progress"), { loaded }));
    });
    stats.loading.end = Math.max(performance.now(), stats.loading.first);
    stats.loaded = body.byteLength;
    stats.total = body.byteLength;
    stats.bwEstimate = (stats.total * 8000) / (stats.loading.end - stats.loading.first);
    const data =
      context.responseType === "arraybuffer"
        ? body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength)
        : new TextDecoder().decode(body);
    this.#ended(stopping, (callbacks) => {
      callbacks.onSuccess({ url: context.url, data, code: answer.status }, stats, context, answer);
    });
  }

  /** Ends a load that failed with response, unless its policy's error retry makes it again. */
  #failed(
    stopping: AbortController,
    response: LoaderResponse,
    tell: (callbacks: LoaderCallbacks<LoaderContext>) => void,
  ): void {
    const retry = this.#config?.loadPolicy.errorRetry ?? null;
    if (this.#stopping === stopping && this.#retried(retry, { isTimeout: false, response })) {
      return;
    }
    this.#ended(stopping, tell);
  }

  /** Tells the load's end to its callbacks, unless it was stopped (aborted or timed out) first. */
  #ended(
    stopping: AbortController,
    tell: (callbacks: LoaderCallbacks<LoaderContext>) => void,
  ): void {
    if (this.#stopping !== stopping) {
      return;
    }
    clearTimeout(this.#timer);
    this.#stopping = undefined;
    const callbacks = this.#callbacks;
    if (callbacks !== undefined) {
      tell(callbacks);
    }
  }
}
