// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of list-box.tsx, kept apart from its view so that another view layer can take them (D895). */

import { type Context, createContext, use } from "react";

/**
 * Which submenu (ListSubmenu) holds its list's place, by its id, undefined for none, and the way to
 * open one or return from it: each list's own, and each open submenu's for its entries.
 */
interface SubmenuShown {
  readonly openId: string | undefined;
  readonly setOpenId: (id: string | undefined) => void;
}

export const SubmenuShownContext: Context<SubmenuShown> = createContext<SubmenuShown>({
  openId: undefined,
  setOpenId: () => undefined,
});

/**
 * Whether an entry is hidden, a submenu of its list holding the list's place (ListSubmenu, D490):
 * hidden, not taken away, so a stepper's or a switch's state stays as it was when the list returns.
 */
export function useIsUnderASubmenu(): boolean {
  return use(SubmenuShownContext).openId !== undefined;
}
