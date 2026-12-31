// SPDX-License-Identifier: MPL-2.0

import type { PlaybackFailure } from "@orpheum/player";
import type { Api } from "@orpheum/sdk/client";
import { archiveSendOver, keepLogEntry, uploadLogEveryHalfMinute } from "@orpheum/sdk/log-archive";
import { clientProblemOf, reportFailure, sendFailuresTo } from "@orpheum/sdk/problem";
import type { StringStorage } from "@orpheum/sdk/steps";

/** The guest session's way to the core the receiver's failures go by now, while a cast has one. */
let reportsTo: Api | undefined;

/** Whether the SDK's sink is this module's yet: it is set once a page load. */
let isSinkSet = false;

/** The receiver's storage, or undefined where it has none or refuses it. */
function receiverStorage(): StringStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** A new Idempotency-Key for an upload. */
function newKey(): string {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

/**
 * Keeps the receiver's failures and notes in its storage and uploads them to the core's log by api,
 * a cast's guest session, every 30 s, as the web client does (D901 §5), until the returned letting
 * go: they lived on the television's screen alone (D590 §4). The sink is set at the first, so what
 * failed before any cast waits for it and the page's bound holds across its casts; what failed
 * between casts waits for the next. A Watch Together guest's part gives its membership's way, as a
 * guest reports by the grant it holds (D590 §3).
 */
export function reportFailuresThrough(api: Api): () => void {
  reportsTo = api;
  if (!isSinkSet) {
    isSinkSet = true;
    const storage = receiverStorage();
    if (storage !== undefined) {
      sendFailuresTo((text, level, facts) => {
        keepLogEntry(
          storage,
          clientProblemOf({ text, level, facts }, globalThis.location.pathname),
          Date.now(),
        );
      });
      uploadLogEveryHalfMinute({
        storage,
        send: () => (reportsTo === undefined ? undefined : archiveSendOver(reportsTo)),
        newKey,
      });
    }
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
