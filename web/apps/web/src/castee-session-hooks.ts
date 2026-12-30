// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of castee-session.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { CastSending } from "@orpheum/sdk/live-messages";
import { useMemo, useState } from "react";
import { startAtOrResume } from "./router.ts";
import type { PlaysHereFrom } from "./castee-cast-end.ts";
import { useServices } from "./services.ts";
import type { AroundFile } from "./around-file.ts";
import { useCastSent } from "./session-store.ts";

/**
 * The cast castId as the live connection says it, and after it ends, as it was last said, so its
 * end is said; undefined until it is said.
 */
export function useHeldCast(castId: number): CastSending | undefined {
  const sending = useCastSent();
  const now = sending?.castId === castId ? sending : undefined;
  const [held, setHeld] = useState<CastSending | undefined>(now);
  if (now !== undefined && now !== held) {
    setHeld(now); // kept as it renders, so it is there once the cast ends
  }
  return now ?? held;
}

/**
 * Plays the film of the cast's last word here again, from positionMs, paused there where isPaused, or from
 * its own start where positionMs is undefined, no place being known (D549 §3): on the
 * page shown where it is the page's film (onPlayHere); else on that film's Play page, in this one's
 * place, its address carrying no take-back (isTakenBack): it starts as a place picked (D633).
 * Nothing played on the receiver, the page goes home (D446 §2).
 */
export function usePlaysHere(
  sent: CastSending,
  pageFileId: number,
  onPlayHere: PlaysHereFrom,
): PlaysHereFrom {
  const { navigation } = useServices();
  return (...played) => {
    const [positionMs, isPaused = false] = played;
    if (sent.fileId === 0) {
      navigation.replace({ screen: "home" }); // nothing was on: nothing to take on (D446 §2)
    } else if (sent.fileId === pageFileId) {
      onPlayHere(...played);
    } else {
      navigation.replace({
        screen: "play",
        fileId: sent.fileId,
        start: startAtOrResume(positionMs), // none known: the film's own start, never 0 (D549 §3)
        shouldPlayHere: true,
        ...(isPaused ? { isPaused: true } : {}),
      });
    }
  };
}

/**
 * The episodes the remote has read the cast's moves to and back to, by their files: what plays after
 * and before each film the cast plays names its episode (useAroundFile), noted as it is read.
 */
export function useEpisodesMovedTo(): {
  readonly note: (around: AroundFile) => void;
  readonly of: (fileId: number) => number | undefined;
} {
  const [episodes] = useState(() => new Map<number, number>());
  return useMemo(
    () => ({
      note: (around) => {
        for (const episode of [around.upNext?.episode, around.previous]) {
          if (episode !== undefined) {
            episodes.set(episode.fileId, episode.itemId);
          }
        }
      },
      of: (fileId) => episodes.get(fileId),
    }),
    [episodes],
  );
}
