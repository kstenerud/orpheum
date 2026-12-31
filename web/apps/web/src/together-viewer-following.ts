// SPDX-License-Identifier: MPL-2.0

import { isOnWirelessTarget } from "@orpheum/player/without-hls";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { TellsCannotKeepUp } from "@orpheum/sdk/together-connection-abilities";
import { followGroup } from "@orpheum/sdk/together-follow-group";
import { playedMutedEvent, soundOnAtTap } from "@orpheum/sdk/together-sound";
import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from "react";

import { controlsBeyondThePageOf, pageThatPausesWhenHidden } from "./handheld.ts";
import { useDiagnosisNotes } from "./together-diagnosis.ts";
import { monotonicMs } from "./use-together.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * What a viewer's video follows: the session's connection. Its volume is the video's own, which the
 * player's 🔊 sets (D440 §2).
 */
export interface Following {
  readonly connection: TogetherConnection & TellsCannotKeepUp;
}

/** Whether the film plays muted, the browser having refused its sound, and the tap that turns it on. */
export interface MutedFilm {
  readonly isMuted: boolean;
  readonly turnSoundOn: () => void;
}

/**
 * The rights the follower leads by, as the roster says them now: a signed-in guest's change as they
 * watch, the host giving or taking them (D752 §7), and a seek just given would else be undone.
 */
function useLeadRights(connection: TogetherConnection): {
  readonly canPlayPause: boolean;
  readonly canSeek: boolean;
} {
  const canPlayPause = useSyncExternalStore(
    connection.subscribe,
    () => connection.snapshot().rights.canPlayPause,
  );
  const canSeek = useSyncExternalStore(
    connection.subscribe,
    () => connection.snapshot().rights.canSeek,
  );
  return { canPlayPause, canSeek };
}

/**
 * Makes the video follow the group while it plays fileId, waiting at aheadStartPositionMs where its start
 * began ahead of the playing group (D628 §4), and says when it plays
 * muted: a browser refuses a film's sound that no recent tap started, and a guest's starts
 * long after their Join (playedMutedEvent).
 */
export function useFollowing(
  videoRef: RefObject<VideoElement | null>,
  film: {
    readonly fileId: number;
    readonly following: Following;
    readonly aheadStartPositionMs: number | undefined;
  },
): MutedFilm {
  const { fileId, aheadStartPositionMs } = film;
  const { connection } = film.following;
  const [isMuted, setIsMuted] = useState(false);
  const { canPlayPause, canSeek } = useLeadRights(connection);
  useDiagnosisNotes(videoRef, connection);
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    const onPlayedMuted = (): void => {
      setIsMuted(true);
    };
    video.addEventListener(playedMutedEvent, onPlayedMuted);
    const stopFollowing = followGroup(video, connection, {
      fileId,
      // A player's own presses never move to another episode: that is the Up next offer's.
      leads: { canPlayPause, canSeek, canNext: false },
      monotonicMs,
      page: pageThatPausesWhenHidden(),
      // On an AirPlay receiver its sync gives the receiver room (D522 §2).
      isOnWirelessTarget: () => isOnWirelessTarget(video),
      // There, in an iPhone's full-screen player and in picture in picture, an unmarked pause or play
      // is its person's; on the page only a command's is (D630 §1).
      hasControlsBeyondThePage: controlsBeyondThePageOf(video),
      // A start ahead of its playing group waits where it began for the group (D628 §4).
      aheadStartPositionMs,
    });
    return () => {
      stopFollowing();
      video.removeEventListener(playedMutedEvent, onPlayedMuted);
    };
  }, [videoRef, connection, fileId, canPlayPause, canSeek, aheadStartPositionMs]);
  const turnSoundOn = useCallback(() => {
    const video = videoRef.current;
    if (video !== null) {
      soundOnAtTap(video, connection);
    }
    setIsMuted(false);
  }, [videoRef, connection]);
  // While the film plays muted, any tap on the page turns its sound on, as any tap plays the voices
  // the browser refused: an iPhone guest tapped once for the film and again for the voices (the
  // owner, 2026-10-13: "only needs to tap once to hear both video and voice").
  useEffect(() => {
    if (!isMuted) {
      return undefined;
    }
    document.addEventListener("click", turnSoundOn, true);
    return () => {
      document.removeEventListener("click", turnSoundOn, true);
    };
  }, [isMuted, turnSoundOn]);
  return { isMuted, turnSoundOn };
}
