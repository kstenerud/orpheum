// SPDX-License-Identifier: MPL-2.0

/**
 * A Watch Together remote's bar's source: where the session says its film stands, moved on by the
 * clock while it plays, and its seeks and plays sent to the session (now-playing-read.tsx reads it
 * for the bar).
 */

import type { GroupCommand, TogetherConnection } from "@orpheum/sdk/together-connection";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { scrubPauseWindowMs } from "@orpheum/sdk/together-lead";
import { isGroupToPlay } from "@orpheum/sdk/together-roster";
import type { PlayerSource } from "./playback-target.ts";
import { useSeekAhead, type ChosenSeek } from "./seek-ahead.ts";
import { usePositionNow } from "./session-position.ts";

/**
 * A remote's bar's source (PlayerSource), with where the session last said its film stands, moved on
 * by the clock while it plays and no seek chosen here counted (reportedPositionMs, PlaybackTarget's): 0
 * while unknown.
 */
export type RemoteSource = PlayerSource & { readonly reportedPositionMs: number };

/**
 * A session's film as a remote's bar plays it (remoteSource), from what the session says and the
 * clock: the bar's (now-playing-read.tsx), and the castee's through the session (useCasteeTarget).
 */
export function useRemoteSource(remote: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: TogetherConnection | undefined;
  /** How long the film lasts, in ms; 0 while not known. */
  readonly durationMs: number;
  /**
   * Whether the session's film is heard to play, as the remote's own connection cannot say: false
   * while the device that plays it is not heard (D550), the remote not ready and its time standing
   * where the last report left it. True where not given.
   */
  readonly isHeard?: boolean;
}): RemoteSource {
  const isHeard = remote.isHeard ?? true;
  const positionMs = usePositionNow(remote.snapshot, isHeard);
  const { connection, durationMs } = remote;
  const chosen = useSeekAhead((positionMs) => {
    const most = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
    connection?.command({ command: "seek", positionMs: Math.min(Math.max(0, positionMs), most) });
  });
  return remoteSource({ ...remote, positionMs, chosen, isHeard });
}

/**
 * A session's film as the remote's bar plays it: where it stands, as its player last said and the
 * clock has moved it on, or where a seek being chosen sends it (ahead); playing while its group is to
 * play (isGroupToPlay), a seek's wait for its player included; its commands sent over the session, a
 * seek once its moves rest.
 */
function remoteSource(remote: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: TogetherConnection | undefined;
  readonly positionMs: number | undefined;
  readonly durationMs: number;
  readonly chosen: ChosenSeek;
  readonly isHeard: boolean;
}): RemoteSource {
  const { connection, positionMs, durationMs } = remote;
  const { ahead } = remote.chosen;
  // A group waiting for its leader to play, as through each seek of a playing film, is to play: it
  // shows Pause, and a press pauses it where the seek lands (isGroupToPlay).
  const isPlaying = isGroupToPlay(remote.snapshot?.group?.state);
  const send = (command: GroupCommand): void => {
    connection?.command(command);
  };
  return {
    positionMs: ahead.shownMs(positionMs ?? 0),
    reportedPositionMs: positionMs ?? 0,
    durationMs,
    isPaused: !isPlaying,
    isReady: remote.isHeard && remote.snapshot?.status === "connected" && positionMs !== undefined,
    playOrPause: () => {
      ahead.land();
      send({ command: isPlaying ? "pause" : "play" });
    },
    seekTo: (positionMs) => {
      ahead.aim(positionMs, scrubPauseWindowMs);
    },
  };
}
