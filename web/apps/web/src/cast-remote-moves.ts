// SPDX-License-Identifier: MPL-2.0

/**
 * The remote's ⏮ and ⏭, which the Play page over the castee (play-castee.tsx) and the bar of what
 * plays elsewhere (now-playing-read.tsx) both draw. Apart from the remote's menus
 * (cast-remote-choices.tsx), which reach the player's entry and hls.js: the bar, loaded on every
 * page, loads neither (home-imports.test.ts).
 */

import type { CastSending } from "@orpheum/sdk/live-connection";

import type { AroundFile, Previous } from "./around-file.ts";
import { useCastRequests } from "./cast-requests.ts";
import type { SequenceMoves } from "./player-control.ts";
import { fromTheStart } from "./router.ts";

/**
 * The remote's ⏮ (D440 §5), as the player's (D407 §2): the episode before the cast's film, previous,
 * as the remote's one read of what plays around it says (D477 §2), which the receiver is handed to
 * play (D364 §3) from 0:00, wherever its person left it, as the player's previous plays it (the
 * owner, 2026-12-04); none, and no button, where nothing plays before it, as on the player (the plan's
 * "restart or previous" names no restart the player has).
 */
function useRemotePrevious(sent: CastSending, previous: Previous | undefined): SequenceMoves {
  const { playIn } = useCastRequests();
  if (previous === undefined || previous.unavailable !== undefined) {
    return {};
  }
  const { fileId, itemId } = previous;
  return {
    previous: () => {
      playIn(sent.castId, { fileId, itemId, start: fromTheStart }).catch(() => undefined); // the cast goes on as it was
    },
  };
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
