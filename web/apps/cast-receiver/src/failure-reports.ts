// SPDX-License-Identifier: MPL-2.0

import type { PlaybackFailure } from "@orpheum/player";
import type { Api } from "@orpheum/sdk/client";
import {
  clientProblemOf,
  reportFailure,
  sendFailuresTo,
  type ClientProblem,
  type FailureSend,
} from "@orpheum/sdk/problem";

/** The guest session's way to the core the receiver's failures go by now, while a cast has one. */
let reportsTo: Api | undefined;

/** Whether the SDK's sink is this module's yet: it is set once a page load. */
let isSinkSet = false;

/** The most lines held while the receiver casts by no session: a start's few failures. */
export const heldLinesMost = 10;

/**
 * The lines met while the receiver cast by no session, sent once one comes: a television whose cast
 * failed before its session was taken said so on its screen alone (the logging drill, 2026-12-01).
 */
const held: ClientProblem[] = [];

/** Sends body to the core's log by api, a failure to send it dropped, not reported. */
function post(api: Api, body: ClientProblem): void {
  void api.POST("/client-problems", { body }).catch(() => undefined);
}

/**
 * Sends a line to the core's log by the session the receiver casts by now, holding it, up to
 * heldLinesMost, while there is none.
 */
const sendToTheCore: FailureSend = (text, level, facts) => {
  const body = clientProblemOf({ text, level, facts }, globalThis.location.pathname);
  if (reportsTo !== undefined) {
    post(reportsTo, body);
  } else if (held.length < heldLinesMost) {
    held.push(body);
  }
};

/**
 * Sends the receiver's failures to the core's log by api, a cast's guest session, until the
 * returned letting go: they lived on the television's screen alone (D590 §4). The sink is set at the
 * first, so what failed before any cast is sent then and the page's bound holds across its casts;
 * what failed between casts is held, a few, and sent by the next. A Watch Together guest's part gives
 * its membership's way, as a guest reports by the grant it holds (D590 §3).
 */
export function reportFailuresThrough(api: Api): () => void {
  reportsTo = api;
  if (!isSinkSet) {
    isSinkSet = true;
    sendFailuresTo(sendToTheCore);
  }
  for (const body of held.splice(0)) {
    post(api, body);
  }
  return () => {
    if (reportsTo === api) {
      reportsTo = undefined;
    }
  };
}

/**
 * Reports a player's failure of the film played, with its code, what failed, its file and its
 * playback by the number the core's log lines name it by (D590 §4; the owner, 2026-12-01): a
 * person's cast and a Watch Together guest's part alike.
 */
export function reportPlayerFailed(
  failure: PlaybackFailure,
  whatFailed: string | undefined,
  played: { readonly fileId: number; readonly playbackId: number | undefined },
): void {
  reportFailure(new Error(`the player failed: ${failure}`), "Orpheum: the player failed", {
    code: failure,
    whatFailed,
    fileId: played.fileId,
    playbackId: played.playbackId,
  });
}
