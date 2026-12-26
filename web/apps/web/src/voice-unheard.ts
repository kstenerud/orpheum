// SPDX-License-Identifier: MPL-2.0

import { linkLookEveryMs } from "@orpheum/sdk/together-link";
import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import { useEffect, useSyncExternalStore } from "react";

// Whom this tab cannot hear (D867 §3, §12): voice's own judgement, each look against the one before
// (the SDK's HearingJudge), read as often as a device looks at its link, and kept, by the session's
// membership, for the view's status pop-ups (status-pop-ups.ts). Nothing is sent: each device judges
// the voices it hears.

/** Those unheard in each session, by its membership's credential; none kept for one heard in full. */
const unheardBy = new Map<string, ReadonlySet<number>>();
const listeners = new Set<() => void>();
/** No one unheard: one set, so a reader sees no change while nothing changes. */
const noOne: ReadonlySet<number> = new Set();

/** Keeps whom the session of credential's voice cannot hear, telling the readers where it changed. */
function noteUnheard(credential: string, memberIds: ReadonlySet<number>): void {
  const was = unheardBy.get(credential) ?? noOne;
  if (was.size === memberIds.size && [...was].every((memberId) => memberIds.has(memberId))) {
    return;
  }
  if (memberIds.size === 0) {
    unheardBy.delete(credential);
  } else {
    unheardBy.set(credential, memberIds);
  }
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Reads whom voice cannot hear every linkLookEveryMs, a read at a time, and keeps it for the session of
 * credential; the returned stop ends it and forgets it, the tab then hearing no voice to judge.
 */
export function followUnheard(
  credential: string,
  voice: Pick<TogetherVoice, "readUnheard">,
): () => void {
  let isReading = false;
  let isStopped = false;
  const timer = setInterval(() => {
    if (isReading) {
      return;
    }
    isReading = true;
    void voice
      .readUnheard()
      .catch(() => noOne)
      .then((memberIds) => {
        if (!isStopped) {
          noteUnheard(credential, memberIds);
        }
      })
      .finally(() => {
        isReading = false;
      });
  }, linkLookEveryMs);
  return () => {
    isStopped = true;
    clearInterval(timer);
    noteUnheard(credential, noOne);
  };
}

/** Keeps whom voice cannot hear for the session of credential, until it goes. */
export function useUnheardNoted(credential: string, voice: TogetherVoice): void {
  useEffect(() => followUnheard(credential, voice), [credential, voice]);
}

/** Calls listener whenever whom a session's voice cannot hear changes; returns the unsubscribe. */
function subscribeToUnheard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whom the voice of credential's session cannot hear now, by member id, drawn again as it changes. */
export function useUnheard(credential: string | undefined): ReadonlySet<number> {
  const read = (): ReadonlySet<number> =>
    credential === undefined ? noOne : (unheardBy.get(credential) ?? noOne);
  return useSyncExternalStore(subscribeToUnheard, read, read);
}
