// SPDX-License-Identifier: MPL-2.0

import type { SequenceMoves } from "./player-control.ts";
import "./cast-words.ts";

import type { GroupState } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useShowsARemote } from "./hidden-need.ts";
import { PlayerControls } from "./player-controls.tsx";
import { useRemoteSource } from "./remote-source.ts";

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
