// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { JSX, ReactNode } from "react";
import { createPortal } from "react-dom";

import { CornerNotes } from "./corner-notes.tsx";
import { useCornerNotes } from "./corner-notes-hooks.ts";
import { useFilmsStageAround } from "./drawn-film-stage.ts";
import { useTellsYourPoorLink } from "./together-poor-link.ts";
import { useToldComingAndMoves, useTellsOthersActions } from "./together-over-the-film-hooks.ts";

/**
 * A session's panel, drawn where it stands on its page. Where isHomeHidden, as on a guest's page
 * while it casts the group's film (play-group.tsx), it stays drawn, unseen, so what it holds goes on.
 */
export function TogetherPanel(props: {
  readonly children: ReactNode;
  readonly isHomeHidden?: boolean | undefined;
}): JSX.Element {
  return (
    <div className="together-panel" hidden={props.isHomeHidden === true}>
      {props.children}
    </div>
  );
}

/**
 * Its children drawn over the film, inside its stage, so they show while the film fills the window
 * or the screen; where video has no stage yet, where they stand, until it has.
 */
export function OnTheFilmsStage(props: {
  readonly video: HTMLVideoElement | null;
  readonly children: ReactNode;
}): ReactNode {
  const stage = useFilmsStageAround(props.video);
  return stage === null ? props.children : createPortal(props.children, stage);
}

/**
 * The news of the others in the session over the film, so a person watching learns it without
 * opening the panel, a Pill each at the film's bottom-left (CornerNotes, D538 §1): a short note as
 * someone joins (D423; their leaving pops up in their talking circle, D867 §3), who was there as this
 * page came no news, and, to a guest, as the
 * host moves to another of their devices (D740 §4); and a notice of what someone else did, for about
 * four seconds, the newest replacing the one before it (useTellsOthersActions, D740 §6); and, to this
 * person alone, that their connection is poor (useTellsYourPoorLink, D740 §10).
 */
export function NewsOfOthers(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly video: HTMLVideoElement | null;
}): JSX.Element | null {
  const { notes, tell, forget } = useCornerNotes();
  useTellsOthersActions(tell);
  useTellsYourPoorLink(tell);
  useToldComingAndMoves(props.snapshot, tell);
  return notes.length === 0 ? null : (
    <OnTheFilmsStage video={props.video}>
      <CornerNotes notes={notes} onGone={forget} />
    </OnTheFilmsStage>
  );
}
