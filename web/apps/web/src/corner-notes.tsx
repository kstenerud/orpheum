// SPDX-License-Identifier: MPL-2.0

import "./corner-notes.css";

import type { JSX } from "react";

import { actionNoticeShownMs, cornerNoteShownMs, useCornerNoteGoes } from "./corner-note-shown.ts";
import { PersonChip } from "./person-chip.tsx";
import { Pill } from "./pill.tsx";
import type { CornerNote } from "./corner-notes-hooks.ts";

/**
 * The notes, a Pill each, stacked at the film's bottom-left, the newest lowest: just above the
 * overlay's rows while they show, lifted by their measured height (overlay-measure.ts), and at the
 * film's bottom edge while they hide (corner-notes.css). Each tells onGone as its time is up.
 */
export function CornerNotes(props: {
  readonly notes: readonly CornerNote[];
  readonly onGone: (id: number) => void;
}): JSX.Element {
  return (
    <div className="corner-notes">
      {props.notes.map((note) => (
        <CornerNotePill key={note.id} note={note} onGone={props.onGone} />
      ))}
    </div>
  );
}

/** One note, read out once as it shows, gone after cornerNoteShownMs, an action's notice sooner. */
function CornerNotePill(props: {
  readonly note: CornerNote;
  readonly onGone: (id: number) => void;
}): JSX.Element {
  const { note, onGone } = props;
  useCornerNoteGoes(
    note.id,
    onGone,
    note.isAction === true ? actionNoticeShownMs : cornerNoteShownMs,
  );
  const { person } = note;
  return (
    <Pill
      icon={
        person === undefined ? undefined : (
          <PersonChip letters={person.letters} joinOrder={person.joinOrder} />
        )
      }
    >
      {note.text}
    </Pill>
  );
}
