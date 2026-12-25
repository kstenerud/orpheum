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
import type { Direction } from "./input-buttons.ts";

const menuAttribute = "data-listed-pages-menu";
const pageAttribute = "data-listed-pages-page";

/** The mark of a frame's menu, spread into its JSX. */
export const listedPagesMenuMark: { readonly [menuAttribute]: "" } = { [menuAttribute]: "" };

/**
 * The mark of the page a frame shows beside its menu, spread into its JSX: Right from a row of the
 * menu goes into it, to its control level with the row (focus-navigation.ts levelOnThePage, D775 §4).
 */
export const listedPagesPageMark: { readonly [pageAttribute]: "" } = { [pageAttribute]: "" };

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

/** The page shown beside a frame's menu that element is within, where it is in one. */
export function pageBesideMenuAround(element: Element): HTMLElement | undefined {
  return element.closest<HTMLElement>(`[${pageAttribute}]`) ?? undefined;
}

/**
 * Where an arrow in direction from from goes that the engine sends to next, out of the page shown
 * beside a frame's menu from within it (D751): Left to the menu's row of the page shown, whatever
 * lies level with from, where the engine had found the row nearest across, the menu's last beside a
 * page's lower controls. Up and Down never leave the page (arrowsSearchIn). Anything else, next.
 */
export function leavingThePage(
  from: HTMLElement,
  direction: Direction,
  next: HTMLElement | undefined,
): HTMLElement | undefined {
  const page = pageBesideMenuAround(from);
  if (next === undefined || page === undefined || page.contains(next) || direction !== "left") {
    return next;
  }
  return (page.parentElement === null ? undefined : menuRowIn(page.parentElement)) ?? next;
}

/**
 * Where an arrow in direction from from searches, within region: the page shown beside a frame's
 * menu, for Up and Down from within it, the menu reached by Left alone (D751); else region. Searched
 * whole, the menu, fixed beside a page scrolled down, was nearer to a control the scroll had carried
 * above the screen than the page's own next control, and Down from This device's poster size went
 * nowhere at a computer's width (2026-12-25).
 */
export function arrowsSearchIn(
  from: HTMLElement,
  direction: Direction,
  region: HTMLElement,
): HTMLElement {
  const page = direction === "up" || direction === "down" ? pageBesideMenuAround(from) : undefined;
  return page !== undefined && region.contains(page) ? page : region;
}

/** The page shown beside the menu element stands in, where there is one. */
export function pageBesideMenuOf(element: Element): HTMLElement | undefined {
  const menu = element.closest(`[${menuAttribute}]`);
  const frame = menu?.parentElement ?? null;
  return frame === null ? undefined : pageBesideMenuIn(frame);
}
