// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";

// Whether an answer the tab read is fresh, so a reader of its key starting now need not ask again
// (use-resource.ts, D891 §3).

/**
 * How long an answer read stays fresh, from when its read began (D891 §3): a reader of its key
 * starting within it shows it and asks nothing, a poller asking at its first wait. Play read its film
 * again a moment after the film's page had (the API audit of 2026-12-30, §3).
 */
export const answerFreshForMs = 5_000;

/** When a read began: the time, and how many writes the tab had sent by then. */
export interface ReadBegun {
  readonly atMs: number;
  readonly writes: number;
}

/** How many writes the tab has sent or had answered: any one may change what any read answers. */
let writes = 0;

/** A read beginning now. */
export function readBegunNow(): ReadBegun {
  return { atMs: Date.now(), writes };
}

/** No read: an answer kept so is never fresh, as one a write handed and a reader took. */
export const neverFresh: ReadBegun = { atMs: Number.NEGATIVE_INFINITY, writes: -1 };

/**
 * Whether an answer read as begun says is fresh: begun within answerFreshForMs, and no write sent or
 * answered since. A write may change any answer, and the screen that wrote reads anew only what it
 * knows it changed: Make link's new link was missing from the session's details read a moment before.
 */
export function isFreshSince(begun: ReadBegun): boolean {
  const ageMs = Date.now() - begun.atMs;
  return begun.writes === writes && ageMs >= 0 && ageMs < answerFreshForMs;
}

/**
 * Requests that change nothing a read answers, so end no answer's freshness: what the page shows
 * (interest), a problem reported, and a playback opened, as the film's page warms Play's.
 */
function isChangingNothingRead(method: string, schemaPath: string): boolean {
  return (
    schemaPath.startsWith("/interest/") ||
    schemaPath === "/client-log-archives" ||
    (method === "POST" && schemaPath === "/playback")
  );
}

/** Notes a request of method to schemaPath, sent or answered, as a write where it is one. */
function noteRequest(method: string, schemaPath: string): void {
  if (method !== "GET" && method !== "HEAD" && !isChangingNothingRead(method, schemaPath)) {
    writes += 1;
  }
}

/**
 * Api, ending every answer's freshness at each write it sends, as it is sent and as it is answered:
 * every api the tab reads by is made so.
 */
export function endingFreshnessAtWrites(api: Api): Api {
  api.use({
    onRequest({ request, schemaPath }) {
      noteRequest(request.method, schemaPath);
    },
    onResponse({ request, schemaPath }) {
      noteRequest(request.method, schemaPath);
    },
  });
  return api;
}
