// SPDX-License-Identifier: MPL-2.0

/** What more-actions.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import type { ReactNode } from "react";
import type { Route } from "./router.ts";

/**
 * One of a page's rarely used actions: its name in the menu, and either the dialog it opens, given
 * how to close it, what it does at once, chosen, where it can be undone (a card's Hide), or a choice
 * among a few, its list taking the menu's place at the opener (ListSubmenu), not a dialog (D538 §3:
 * a title's version).
 */
export type MoreAction = {
  readonly key: string;
  readonly label: string;
} & (
  | { readonly dialog: (close: () => void) => ReactNode }
  | { readonly onChoose: () => void }
  | { readonly submenu: MoreSubmenu }
);

/** A choice the "…" offers in a list of its own: its value now, and its choices. */
export interface MoreSubmenu {
  /** Its value now, as the entry shows it: "Version 1". */
  readonly value: string;
  readonly choices: readonly MoreChoice[];
}

/** One choice of a MoreSubmenu: a route it goes to, or what it does, chosen. */
export type MoreChoice = {
  readonly key: string;
  readonly label: string;
  readonly isCurrent?: boolean;
} & ({ readonly to: Route } | { readonly onChoose: () => void });
