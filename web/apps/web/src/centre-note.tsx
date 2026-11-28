// SPDX-License-Identifier: MPL-2.0

import "./centre-note.css";

import type { JSX, ReactNode } from "react";

/**
 * The one note in the centre of the picture it lies over (standards/ui.md rule 15): its words, a
 * Pill, as wide as they need up to the picture's width less one side room, the same everywhere,
 * wrapping and growing downward where they do not fit; and, given `under`, what comes with it (a
 * Cancel, why it failed) on lines below them, the words staying where they are as that comes and
 * goes. The one placement of the volume a moment, the line over a film the browser would not start,
 * a part skipped, the reopening's note, the waiting sign's words and a cast's sign: they were placed
 * four ways, each with its own side room, so long words wrapped differently at each on a phone (the
 * owner, 2026-11-28). `className` names the user, for its own look and its tests; it places nothing.
 */
export function CentreNote(props: {
  readonly className: string;
  readonly isHidden?: boolean;
  readonly under?: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <span className={`centre-note ${props.className}`} hidden={props.isHidden === true}>
      {props.children}
      {props.under === undefined ? null : <span className="centre-note__under">{props.under}</span>}
    </span>
  );
}
