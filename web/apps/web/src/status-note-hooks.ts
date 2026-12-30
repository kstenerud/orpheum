// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of status-note.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { problemText } from "./problem.ts";
import type { Route } from "./router.ts";

/**
 * What a status note says (D538): that a list or a panel is empty and the next step; that something
 * could not be done, and Try again where trying again can help; that it is still loading; or how a
 * submitted form went.
 */
export type StatusNoteTold =
  | {
      readonly kind: "empty";
      /** Why there is nothing, a sentence. */
      readonly text: string;
      readonly detail?: string;
      /** The next step: its words and what it does, or the page it leads to. */
      readonly next?: EmptyNext;
    }
  | {
      readonly kind: "problem";
      /** What could not be done, never only "Error". */
      readonly text: string;
      /** Where trying again can help. */
      readonly onTryAgain?: (() => void) | undefined;
      /**
       * The id the fields a form's refusal is about are described by (field.tsx's useFormFields's
       * problemId), so a screen reader on a marked field hears why.
       */
      readonly id?: string | undefined;
      /**
       * Whether it tells of what happened before the person arrived (a session the server ended), a
       * polite status rather than an alert: nothing they did just failed.
       */
      readonly isFromBefore?: boolean;
    }
  | { readonly kind: "loading"; readonly text: string }
  | { readonly kind: "success"; readonly text: string };

/** An empty note's next step: a button doing it, or a link to the page where it is done. */
export type EmptyNext =
  | { readonly label: string; readonly onPress: () => void }
  | { readonly label: string; readonly to: Route };

/**
 * How a change that saves itself went (ui.md §14, a form that saves itself): "Saved", or the
 * refusal in its place, or nothing yet.
 */
export type SaveTold = Extract<StatusNoteTold, { kind: "success" | "problem" }> | undefined;

/**
 * One field's saving at once: save sends a change and told says how it went, for its StatusNote;
 * the refusal in the viewer's words (problemText).
 */
export function useSaveState(): {
  readonly told: SaveTold;
  readonly save: (send: () => Promise<void>) => Promise<boolean>;
} {
  const { t } = useTranslation();
  const [told, setTold] = useState<SaveTold>(undefined);
  const save = useCallback(
    async (send: () => Promise<void>): Promise<boolean> => {
      try {
        await send();
        setTold({ kind: "success", text: t("common.saved") });
        return true;
      } catch (cause: unknown) {
        setTold({ kind: "problem", text: problemText(t, cause) });
        return false;
      }
    },
    [t],
  );
  return { told, save };
}
