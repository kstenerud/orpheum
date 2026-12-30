// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of library-manage.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./libraries-words.ts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { attentionLine } from "./attention-lines.ts";
import { usePageAttention } from "./attention-list-hooks.ts";
import type { Library } from "./libraries-model.ts";
import type { ChangeDetection } from "./library-requests.ts";
import { useSaveState, type SaveTold } from "./status-note-hooks.ts";

/**
 * Sending a way of noticing changes as it is chosen, not the one last sent again; a refused one may
 * be sent again.
 */
export function useSentOnce(
  library: Library,
  onSave: (choice: ChangeDetection) => Promise<void>,
): { readonly told: SaveTold; readonly send: (choice: ChangeDetection) => void } {
  const { told, save } = useSaveState();
  const [sent, setSent] = useState(() => choiceKey(library));
  const send = (choice: ChangeDetection): void => {
    if (choiceKey(choice) === sent) {
      return;
    }
    setSent(choiceKey(choice));
    void save(async () => {
      await onSave(choice);
    }).then((isSaved) => {
      if (!isSaved) {
        setSent("");
      }
    });
  };
  return { told, send };
}

/** A way of noticing changes as one string, to tell whether it is the one last sent. */
function choiceKey(choice: ChangeDetection): string {
  return `${choice.changeDetection}:${String(choice.checkEveryHours)}`;
}

/**
 * The lines of a library's rescan that gave up, which lead here and so are said beside its Rescan
 * (D832 §1), in the words Overview says them in.
 */
export function useRescanGaveUpLines(libraryId: number): readonly string[] {
  const { t, i18n } = useTranslation();
  return usePageAttention("librarySetup")
    .filter((item) => item.kind === "rescanGaveUp" && item.libraryId === libraryId)
    .map((item) => attentionLine(t, item, i18n.language)?.text ?? "");
}
