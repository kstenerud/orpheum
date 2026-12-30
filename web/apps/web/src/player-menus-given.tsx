// SPDX-License-Identifier: MPL-2.0

import { useMemo, type JSX, type ReactNode, type RefObject } from "react";

import { usePlaybackHere } from "./playback-here.ts";
import { PlayerDebugTools, PlayerMenusContext } from "./player-menus.tsx";
import type { PlayerMenusWays } from "./player-menus-hooks.ts";

/**
 * Gives children the page's ways for the overlay's menus (PlayerMenusContext), with how the film
 * plays here for the Debug drawer's How it plays (usePlaybackHere; D444, R72), converted on its
 * ladder and else its file as it is, and the Debug drawer's player tools (PlayerDebugTools). The one
 * way a page playing a film gives them: a person's Play page and a Watch Together guest's (D754 §6).
 */
export function PlayerMenusGiven(props: {
  readonly ways: Omit<PlayerMenusWays, "playback">;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly isOnLadder: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { ways } = props;
  const playback = usePlaybackHere(props.videoRef, props.isOnLadder ? "converted" : "direct");
  const given = useMemo(() => ({ ...ways, playback }), [ways, playback]);
  return (
    <PlayerMenusContext value={given}>
      {props.children}
      <PlayerDebugTools />
    </PlayerMenusContext>
  );
}
