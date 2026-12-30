// SPDX-License-Identifier: MPL-2.0

import type { Middleware } from "openapi-fetch";

/**
 * How long a GET waits for its answer to begin before it is given up and asked once more (D891 §3):
 * longer than any read the server holds, short enough that a request lost on a network that changed
 * under it is not waited on for good.
 */
export const getTimeoutMs = 30_000;

/** How many answers the client keeps to revalidate by their ETag: the reads a tab polls, and more. */
const keptAnswersMax = 256;

/** An answer kept by its ETag: its text, and the value read from it, read once. */
interface KeptAnswer {
  readonly etag: string;
  readonly text: string;
  readonly contentType: string;
  readonly read: () => unknown;
}

/** The answer text tagged etag, kept to be read as JSON once at most. */
function keptOf(etag: string, text: string, contentType: string): KeptAnswer {
  let value: unknown;
  let isRead = false;
  const read = (): unknown => {
    if (!isRead) {
      value = JSON.parse(text);
      isRead = true;
    }
    return value;
  };
  return { etag, text, contentType, read };
}

/**
 * Revalidates each GET by the ETag of the answer it had (D891 §3): the request names it in
 * If-None-Match, and a 304 is read as that answer again, the very value read from it before, so a
 * reader tells an unchanged answer by its identity alone. The value is shared by every read of the
 * answer, and so is read and never changed. Kept by URL and Authorization, the most recent
 * keptAnswersMax.
 */
export function revalidating(): Middleware {
  const kept = new Map<string, KeptAnswer>();
  const keyOf = (request: Request): string =>
    `${request.url} ${request.headers.get("Authorization") ?? ""}`;
  return {
    onRequest({ request }) {
      const answer = request.method === "GET" ? kept.get(keyOf(request)) : undefined;
      if (answer !== undefined && !request.headers.has("If-None-Match")) {
        request.headers.set("If-None-Match", answer.etag);
      }
      return request;
    },
    async onResponse({ request, response }) {
      if (request.method !== "GET") {
        return response;
      }
      const key = keyOf(request);
      const had = kept.get(key);
      if (response.status === 304 && had !== undefined) {
        return answerOf(had);
      }
      const etag = response.headers.get("ETag");
      if (response.status !== 200 || etag === null) {
        kept.delete(key);
        return response;
      }
      const answer = keptOf(
        etag,
        await response.text(),
        response.headers.get("Content-Type") ?? "application/json",
      );
      kept.delete(key);
      kept.set(key, answer);
      if (kept.size > keptAnswersMax) {
        kept.delete(kept.keys().next().value ?? key);
      }
      return answerOf(answer);
    },
  };
}

/**
 * A kept answer as a response, its JSON read once and the same value given at every read. Its
 * Content-Length is said, so the client reads it by json() rather than its text.
 */
function answerOf(answer: KeptAnswer): Response {
  const headers = new Headers();
  headers.set("Content-Type", answer.contentType);
  headers.set("Content-Length", String(new TextEncoder().encode(answer.text).length));
  headers.set("ETag", answer.etag);
  const response = new Response(answer.text, { status: 200, headers });
  return Object.assign(response, { json: () => Promise.resolve(answer.read()) });
}

/** A request the client may send again, and what ends its wait. */
interface Sent {
  readonly again: Request;
  readonly callers: AbortSignal;
  readonly stop: () => void;
}

/** A request as sent, and what ends the wait for its answer. */
interface Timed {
  readonly request: Request;
  readonly stop: () => void;
}

/**
 * request as sent: a GET given timeoutMs to answer, and given up with its caller (callers); any
 * other request as it is.
 */
function timed(request: Request, callers: AbortSignal, timeoutMs: number): Timed {
  if (request.method !== "GET") {
    return { request, stop: () => undefined };
  }
  const ending = new AbortController();
  const end = (): void => {
    ending.abort(new DOMException("the server did not answer in time", "TimeoutError"));
  };
  const timer = setTimeout(end, timeoutMs);
  const giveUp = (): void => {
    ending.abort(callers.reason);
  };
  if (callers.aborted) {
    giveUp();
  } else {
    callers.addEventListener("abort", giveUp, { once: true });
  }
  const stop = (): void => {
    clearTimeout(timer);
    callers.removeEventListener("abort", giveUp);
  };
  return { request: new Request(request, { signal: ending.signal }), stop };
}

/**
 * Gives a GET getTimeoutMs to answer, and sends a GET once more when it fails to arrive or answer in
 * time (D891 §3). A POST that carries an Idempotency-Key, and so is done once however often it is
 * sent, is sent once more when it failed to arrive (fetch's TypeError), not when a transport heard
 * nothing back, which may be the server still at work. A request its caller gave up is never sent
 * again; an answer that arrives, of any status, is the answer.
 */
export function persisting(timeoutMs: number = getTimeoutMs): Middleware {
  const sent = new Map<string, Sent>();
  return {
    onRequest({ request, id }) {
      const isSentAgain =
        request.method === "GET" ||
        (request.method === "POST" && request.headers.has("Idempotency-Key"));
      if (!isSentAgain) {
        return request;
      }
      const again = request.clone();
      const first = timed(request, request.signal, timeoutMs);
      sent.set(id, { again, callers: request.signal, stop: first.stop });
      return first.request;
    },
    async onError({ id, options, error }) {
      const each = sent.get(id);
      sent.delete(id);
      each?.stop();
      if (
        each === undefined ||
        each.callers.aborted ||
        (each.again.method !== "GET" && !(error instanceof TypeError))
      ) {
        return undefined;
      }
      const second = timed(each.again, each.callers, timeoutMs);
      try {
        return await options.fetch(second.request);
      } finally {
        second.stop();
      }
    },
    onResponse({ id, response }) {
      sent.get(id)?.stop();
      sent.delete(id);
      return response;
    },
  };
}
