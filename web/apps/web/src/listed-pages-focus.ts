// SPDX-License-Identifier: MPL-2.0

/**
 * Where focus stands in Server's and Manage's frames (listed-pages-frame.tsx), whose menu lists
 * their pages beside the one chosen (the owner, 2026-12-16: "When entering server or manage, focus
 * should land on the first item of the menu of each, not on the page that menu entry represents. If
 * they press select on that menu item (even if already selected), it then moves focus to the page.
 * They can also move focus to the page by pressing right."): the marks the frame draws with, and
 * what the input layer and the arrows ask of them.
 */

import { firstFocusTargetIn, isFocusTarget } from "./focus-engine.ts";

const menuAttribute = "data-listed-pages-menu";
const pageAttribute = "data-listed-pages-page";

/** The mark of a frame's menu, spread into its JSX. */
export const listedPagesMenuMark: { readonly [menuAttribute]: "" } = { [menuAttribute]: "" };

/**
 * The marks of the page a frame shows beside its menu, spread into its JSX: it is the menu's page,
 * and remembers what last had focus in it (focus-memory.ts), where Right from the menu returns.
 */
export const listedPagesPageMark: {
  readonly [pageAttribute]: "";
  readonly "data-focus-memory": "";
} = { [pageAttribute]: "", "data-focus-memory": "" };

/**
 * Where focus lands as a frame drawn in root is entered: its menu's row of the page shown, the
 * first as Server or Manage opens; else the menu's first row. Undefined where root draws no menu.
 */
export function menuRowIn(root: ParentNode): HTMLElement | undefined {
  const menu = root.querySelector(`[${menuAttribute}]`);
  if (menu === null) {
    return undefined;
  }
  const current = menu.querySelector<HTMLElement>('[aria-current="page"]');
  return current !== null && isFocusTarget(current) ? current : firstFocusTargetIn(menu);
}

/** The row of a frame's menu that element is, or is within. */
export function menuRowOf(element: Element | null): HTMLElement | undefined {
  const menu = element?.closest(`[${menuAttribute}]`) ?? null;
  if (element === null || menu === null) {
    return undefined;
  }
  return element.closest<HTMLElement>("a[href], [role='button'], button") ?? undefined;
}

/** Whether row is the row of the page its menu shows now. */
export function isRowOfPageShown(row: Element): boolean {
  return row.getAttribute("aria-current") === "page";
}

/** The page shown beside the frame's menu in root, where the frame shows one beside it. */
export function pageBesideMenuIn(root: ParentNode): HTMLElement | undefined {
  return root.querySelector<HTMLElement>(`[${pageAttribute}]`) ?? undefined;
}

/** The page shown beside the menu element stands in, where there is one. */
export function pageBesideMenuOf(element: Element): HTMLElement | undefined {
  const menu = element.closest(`[${menuAttribute}]`);
  const frame = menu?.parentElement ?? null;
  return frame === null ? undefined : pageBesideMenuIn(frame);
}
