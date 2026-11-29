// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import {
  expectedGroupPositionMs,
  isGroupToPlay,
  scrubPauseWindowMs,
  type GroupCommand,
  type GroupState,
  type TogetherConnection,
  type TogetherSnapshot,
} from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useShowsARemote } from "./hidden-need.ts";
import type { PlayerSource } from "./playback-target.ts";
import { PlayerControls, type SequenceMoves } from "./player-controls.tsx";
import { useSeekAhead, type SeekAhead } from "./seek-ahead.ts";
import { monotonicMs } from "./use-together.ts";

/** How often a remote's position moves on while the film plays, in ms: a clock's second. */
const tickEveryMs = 1000;

/**
 * The remote of a session's film, a device with no player commanding another's (D88: a cast is Watch
 * Together with a group of one): a cast's receiver from its sender (D337 §5), and a Watch Together
 * group from its host's session page (D364 §15). One remote for both (rule 11). Its bar is the
 * player's own (D369 §1): play and pause, its steps back and forward and its timeline, a drag along
 * the timeline and steps in a row sent as one seek once they have rested (scrubPauseWindowMs), as a
 * leading player's drag is one seek, the timeline showing its place meanwhile and until the film
 * is there (seek-ahead.ts). Where it is given a previous (moves), ⏮ leads the bar, as the player's
 * does (a cast's remote, D440 §5).
 */
export function SessionRemote(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: TogetherConnection | undefined;
  /** How long the film lasts, in ms; 0 while not known. */
  readonly durationMs: number;
  /** What ⏮ plays, where the remote offers it. */
  readonly moves?: SequenceMoves | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  // Its page hidden, it keeps connecting as when shown, so the group's controls stay at hand (D482 §3).
  useShowsARemote();
  const source = useRemoteSource(props);
  const status = props.snapshot?.status;
  return (
    <>
      <output>
        {status === "connecting" || status === "reconnecting"
          ? t(`together.${status}`) // its buttons wait: a press now would be dropped unsaid
          : stateText(t, props.snapshot?.group?.state)}
      </output>
      <PlayerControls
        source={source}
        controls={["previous", "play", "steps", "timeline"]}
        moves={props.moves}
      />
    </>
  );
}

/**
 * A remote's bar's source (PlayerSource), with where the session last said its film stands, moved on
 * by the clock while it plays and no seek chosen here counted (reportedAtMs, PlaybackTarget's): 0
 * while unknown.
 */
export type RemoteSource = PlayerSource & { readonly reportedAtMs: number };

/**
 * A session's film as a remote's bar plays it (remoteSource), from what the session says and the
 * clock: SessionRemote's, and the castee's through the session (useCasteeTarget).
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
  const ahead = useSeekAhead((atMs) => {
    const most = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
    connection?.command({ command: "seek", positionMs: Math.min(Math.max(0, atMs), most) });
  });
  return remoteSource({ ...remote, positionMs, ahead, isHeard });
}

/**
 * Where the session's film is now, moved on each second while it plays; undefined while unknown.
 * Where isHeard is false its time stands where the last second left it (D550).
 */
export function usePositionNow(
  snapshot: TogetherSnapshot | undefined,
  isHeard = true,
): number | undefined {
  const [nowMs, setNowMs] = useState(monotonicMs);
  const isPlaying = snapshot?.group?.state === "playing" && isHeard;
  useEffect(() => {
    if (!isPlaying) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(monotonicMs());
    }, tickEveryMs);
    return () => {
      clearInterval(timer);
    };
  }, [isPlaying]);
  if (snapshot?.group === undefined || snapshot.group.state === "idle") {
    return undefined;
  }
  return expectedGroupPositionMs(snapshot, Math.max(nowMs, snapshot.groupReceivedAtMs));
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
  readonly ahead: SeekAhead;
  readonly isHeard: boolean;
}): RemoteSource {
  const { connection, positionMs, durationMs, ahead } = remote;
  // A group waiting for its leader to play, as through each seek of a playing film, is to play: it
  // shows Pause, and a press pauses it where the seek lands (isGroupToPlay).
  const isPlaying = isGroupToPlay(remote.snapshot?.group?.state);
  const send = (command: GroupCommand): void => {
    connection?.command(command);
  };
  return {
    atMs: ahead.shownMs(positionMs ?? 0),
    reportedAtMs: positionMs ?? 0,
    durationMs,
    isPaused: !isPlaying,
    isReady: remote.isHeard && remote.snapshot?.status === "connected" && positionMs !== undefined,
    playOrPause: () => {
      ahead.land();
      send({ command: isPlaying ? "pause" : "play" });
    },
    seekTo: (atMs) => {
      ahead.aim(atMs, scrubPauseWindowMs);
    },
  };
}

/** Where the session's film stands, in the person's words. */
function stateText(t: TFunction, state: GroupState | undefined): string {
  switch (state) {
    case "playing":
      return t("remote.playing");
    case "paused":
      return t("remote.paused");
    case "idle":
    case "waiting":
    case undefined:
      return t("remote.waiting");
  }
}
