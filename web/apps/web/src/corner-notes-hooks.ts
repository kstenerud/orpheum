// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of corner-notes.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useCallback, useState } from "react";

/** The most notes shown there at once; the oldest goes as one more comes. */
const mostCornerNotes = 3;

/** Whom a note is about, drawn as their chip before its words (PersonChip, D740 §2). */
interface NotedPerson {
  readonly letters: string;
  readonly joinOrder: number | undefined;
}

/**
 * A note to tell: its words alone, or its words and the one person it is about, drawn by their chip
 * where the page knows them. isAction marks a notice of what someone else did (D740 §6): it shows
 * for actionNoticeShownMs, and a new one takes the place of the one before it.
 */
export type NoteTold =
  | string
  | {
      readonly text: string;
      readonly person?: NotedPerson;
      readonly isAction?: boolean;
    };

/** One note at the film's bottom-left, its id telling it from another with the same words. */
export interface CornerNote {
  readonly id: number;
  readonly text: string;
  readonly person?: NotedPerson;
  /** Whether it is a notice of what someone else did (NoteTold's isAction). */
  readonly isAction?: boolean;
}

/** The notes shown, and the id the next one takes. */
interface Told {
  readonly nextId: number;
  readonly notes: readonly CornerNote[];
}

/**
 * The notes at the film's bottom-left (D538 §1; standards/ui.md, over the film): news of other
 * people, "Sam joined", "Alex left", "Sam paused at 41:12". tell adds them,
 * newest last, keeping mostCornerNotes, an action's notice replacing the one before it; each goes
 * cornerNoteShownMs after it came, an action's notice sooner (CornerNotes). first are told as its
 * user is drawn; tell may be called as its user renders.
 */
export function useCornerNotes(first: readonly NoteTold[] = []): {
  readonly notes: readonly CornerNote[];
  readonly tell: (texts: readonly NoteTold[]) => void;
  readonly forget: (id: number) => void;
} {
  const [told, setTold] = useState<Told>(() => added({ nextId: 0, notes: [] }, first));
  const tell = useCallback((texts: readonly NoteTold[]) => {
    setTold((was) => added(was, texts));
  }, []);
  const forget = useCallback((id: number) => {
    setTold((was) => ({ ...was, notes: was.notes.filter((note) => note.id !== id) }));
  }, []);
  return { notes: told.notes, tell, forget };
}

/**
 * told with texts added after its notes, the oldest past mostCornerNotes gone, and an action's notice
 * gone as another comes.
 */
function added(told: Told, texts: readonly NoteTold[]): Told {
  const isActionTold = texts.some((each) => typeof each !== "string" && each.isAction === true);
  const notes = [
    ...told.notes.filter((note) => !(isActionTold && note.isAction === true)),
    ...texts.map((each, index): CornerNote =>
      typeof each === "string"
        ? { id: told.nextId + index, text: each }
        : { id: told.nextId + index, ...each },
    ),
  ];
  return { nextId: told.nextId + texts.length, notes: notes.slice(-mostCornerNotes) };
}
