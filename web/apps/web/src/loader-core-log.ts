// SPDX-License-Identifier: MPL-2.0

/**
 * The page's word to its core's log (POST /client-log-archives) from the loader at a client origin,
 * over the path it reached the core by, before the core's own client runs: one entry, sent at once,
 * as the client's own store is not yet running to keep it.
 */

import { createApi } from "@orpheum/sdk/client";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import type { Session } from "./session.ts";

/** The longest message and page path the core's log takes from a page (client_problems.go). */
const problemMost = 500;
const pageMost = 200;

/** Tells the core's log text as a failure of the page, over send, while session is signed in. */
export async function tellCoreLog(
  send: FetchRequest,
  session: Session,
  text: string,
): Promise<void> {
  if (session.token() === undefined) {
    return;
  }
  const api = createApi({ getToken: session.token, fetch: send });
  await api.POST("/client-log-archives", {
    body: {
      entries: [
        {
          message: text.slice(0, problemMost),
          page: window.location.pathname.slice(0, pageMost),
          metAtMs: Date.now(),
        },
      ],
    },
  });
}
