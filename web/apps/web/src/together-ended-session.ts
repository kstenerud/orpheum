// SPDX-License-Identifier: MPL-2.0

import { expectedPositionMs } from "@orpheum/sdk/together-drift";

import type { SessionState } from "./session-store.ts";

/**
 * A session its host ended, as a guest is told of it (the playback batch's board 38, D740): who
 * ended it, and the film the group watched and how far, where one played. Apart from its pop-up
 * (together-ended.tsx), which loads as it is first shown, as the session's ending reads it in the
 * script every page loads first (together-session-end.ts).
 */
export interface EndedSession {
  readonly hostName: string;
  /** The host's place in the session's join order, which gives their chip its colour (D740 §2). */
  readonly hostJoinOrder: number;
  /** The film the group played as it ended, and where it stood; undefined where none played. */
  readonly film:
    | {
        readonly fileId: number;
        readonly itemId: number | undefined;
        readonly positionMs: number;
      }
    | undefined;
}

/**
 * The ended session state was, read as it ended at nowMs on the device's monotonic clock; undefined
 * where its host is not known, and the guest is told only that the host ended it.
 */
export function endedSessionOf(
  state: SessionState | undefined,
  nowMs: number,
): EndedSession | undefined {
  const host = state?.host;
  if (host === undefined) {
    return undefined;
  }
  const position = state?.position;
  return {
    hostName: host.name,
    hostJoinOrder: host.joinOrder,
    film:
      position === undefined || position.fileId === 0
        ? undefined
        : {
            fileId: position.fileId,
            itemId: position.itemId,
            // Where the group is now, as said when it was told (seeks and holds play no part).
            positionMs: expectedPositionMs(
              { ...position, seekedFromMs: 0, isHeldPlaying: false },
              { receivedMonoMs: position.receivedMonoMs, nowMs },
            ),
          },
  };
}
