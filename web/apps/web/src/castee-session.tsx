// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device sends as the Play page works it, apart from what draws it: the cast held
 * through its end, how it ended, where its castee last stood, and its moves (D555 §5, §8). The Play
 * page over the castee (play-castee.tsx) reads it; what the cast plays and the session this tab
 * hosts are castee-film.tsx's, which the bar of what plays elsewhere reads too.
 */

import type { CastSending } from "@orpheum/sdk/live-connection";
import { useMemo, useState, type JSX, type ReactNode } from "react";

import type { SequenceMoves } from "./player-control.ts";
import { startAtOrResume } from "./router.ts";
import { useRemotePrevious } from "./cast-remote-choices.tsx";
import { useCastRequests } from "./cast-requests.ts";
import type { PlaysHereFrom } from "./castee-cast-end.ts";
import type { WorkedSession } from "./castee-target.ts";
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
 * Plays the film of the cast's last word here again, from atMs, paused there where isPaused, or from
 * its own start where atMs is undefined, no place being known (D549 §3): on the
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
    const [atMs, isPaused = false] = played;
    if (sent.fileId === 0) {
      navigation.replace({ screen: "home" }); // nothing was on: nothing to take on (D446 §2)
    } else if (sent.fileId === pageFileId) {
      onPlayHere(...played);
    } else {
      navigation.replace({
        screen: "play",
        fileId: sent.fileId,
        start: startAtOrResume(atMs), // none known: the film's own start, never 0 (D549 §3)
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

/** Whether the remote's own connection to the server is lost: any of its sessions reconnecting (D553 §4). */
export function isServerLostIn(sessions: readonly (WorkedSession | undefined)[]): boolean {
  return sessions.some((each) => each?.snapshot?.status === "reconnecting");
}

/**
 * The remote's row of menus (D548 §1), aria-disabled while the receiver is not reached (§9), a
 * press on any opener in it then doing nothing.
 */
export function RemoteButtons(props: {
  readonly isDisabled: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { isDisabled } = props;
  return (
    <div
      className="cast-remote__buttons"
      data-focus-container=""
      aria-disabled={isDisabled ? true : undefined}
      onClickCapture={
        isDisabled
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
            }
          : undefined
      }
    >
      {props.children}
    </div>
  );
}

/**
 * The remote's ⏮ and ⏭: ⏮ plays the previous episode in the cast (useRemotePrevious), ⏭ moves the
 * cast on to the next, as its Up next does, where one can play next.
 */
export function useRemoteMoves(sent: CastSending, around: AroundFile | undefined): SequenceMoves {
  const { moveOn } = useCastRequests();
  const previous = useRemotePrevious(sent, around?.previous);
  const upNext = around?.upNext;
  if (upNext === undefined || upNext.episode.unavailable !== undefined) {
    return previous;
  }
  return {
    ...previous,
    next: () => {
      moveOn(sent.castId).catch(() => undefined); // the cast goes on as it was
    },
  };
}
