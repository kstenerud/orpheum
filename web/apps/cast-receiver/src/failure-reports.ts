// SPDX-License-Identifier: MPL-2.0

import { clientProblemOf, sendFailuresTo, type Api, type FailureSend } from "@orpheum/sdk";

/** The guest session's way to the core the receiver's failures go by now, while a cast has one. */
let reportsTo: Api | undefined;

/** Whether the SDK's sink is this module's yet: it is set once a page load. */
let isSinkSet = false;

/** Sends a line to the core's log by the session the receiver casts by now, dropping it if none. */
const sendToTheCore: FailureSend = (text, level, facts) => {
  const body = clientProblemOf({ text, level, facts }, globalThis.location.pathname);
  void reportsTo?.POST("/client-problems", { body }).catch(() => undefined);
};

/**
 * Sends the receiver's failures to the core's log by api, a cast's guest session, until the
 * returned letting go: they lived on the television's screen alone (D590 §4). The sink is set at the
 * first, so what failed before any cast is sent then and the page's bound holds across its casts; a
 * Watch Together guest's membership is never given, as the core refuses it the route (D590 §3).
 */
export function reportFailuresThrough(api: Api): () => void {
  reportsTo = api;
  if (!isSinkSet) {
    isSinkSet = true;
    sendFailuresTo(sendToTheCore);
  }
  return () => {
    if (reportsTo === api) {
      reportsTo = undefined;
    }
  };
}
