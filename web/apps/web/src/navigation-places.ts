// SPDX-License-Identifier: MPL-2.0

import type { DeviceForm } from "./device-on-root.ts";
import type { Route } from "./router.ts";

/*
 * What the navigation holds (D722): its form, the places in it and which of them the person is at,
 * each a plain function of what it is given, so the rail, the tabs and a television's rail are
 * drawings of one answer and none works it out for itself. Nothing here reads the window or the
 * user agent: the form's caller asks input-mode.ts and phone-width.ts.
 */

/**
 * The navigation's form (D722 §1): a rail at the left with a panel over the content, a phone's
 * bar of tabs at the bottom, or a television's rail without names.
 */
export type NavigationForm = "rail" | "tabs" | "television";

/**
 * The shell's class under each form that stands beside or under the screen (app-shell.css), each
 * written whole so that what reads the stylesheets against the code finds it (e2e/shell.spec.ts).
 */
export const shellClassOf: Readonly<Record<NavigationForm, string>> = {
  rail: "app-shell app-shell--rail",
  tabs: "app-shell app-shell--tabs",
  television: "app-shell app-shell--television",
};

/**
 * The navigation's form on each form of device (device-on-root.ts's deviceForm): a television's
 * whatever its width, else tabs at a phone's width and the rail at any wider (D722 §1), so a phone
 * on its side has the rail.
 */
export const navigationFormOf: Readonly<Record<DeviceForm, NavigationForm>> = {
  television: "television",
  phone: "tabs",
  desk: "rail",
};

/** A person's order of the libraries they reach, the first favoriteCount their favorites (D722 §4). */
export interface LibraryOrder {
  readonly libraryIds: readonly number[];
  readonly favoriteCount: number;
}

/** The most favorites a rail shows, however tall it is (D722 §4): a justified constant, the owner's. */
const mostRailFavorites = 5;

/**
 * How many favorites a rail has room for: as many items of itemLength as room holds, room being
 * the length left once the rail's fixed items are placed, both measured by the caller; none when
 * either is not a length, and never more than five.
 */
export function favoritesRoom(room: number, itemLength: number): number {
  if (!(room > 0) || !(itemLength > 0)) {
    return 0;
  }
  return Math.min(mostRailFavorites, Math.floor(room / itemLength));
}

/**
 * The libraries the navigation shows as places of their own, in the person's order: a rail's and a
 * television's first favorites, as many as roomForFavorites (favoritesRoom); none on a phone's
 * tabs, which are Home, Libraries and You alone (D755 §1).
 */
export function shownLibraryIds(
  form: NavigationForm,
  order: LibraryOrder,
  roomForFavorites: number,
): readonly number[] {
  if (form === "tabs") {
    return [];
  }
  const favorites = order.libraryIds.slice(0, Math.max(0, order.favoriteCount));
  return favorites.slice(0, Math.max(0, Math.min(mostRailFavorites, roomForFavorites)));
}

/** One place in the navigation's bar: the rail's items below Menu, or the tabs after it. */
export type NavigationPlace =
  | { readonly kind: "home" }
  | { readonly kind: "library"; readonly libraryId: number }
  /** The list of the person's libraries, which leads to those not shown. */
  | { readonly kind: "libraries" }
  /** The admin's pages, named Server (D722 §9, D724 §3, D725 §1). */
  | { readonly kind: "admin" }
  /**
   * The person's own pages, at Manage's address and named You (D725 §1, D755 §1, R82): the rail's
   * last place and a phone's last tab.
   */
  | { readonly kind: "manage" };

/** Who the navigation is drawn for. */
export interface NavigationAudience {
  readonly isAdmin: boolean;
  /** Whether their rights lack browsing, as a Watch Together guest's do (D871 §12). */
  readonly isBrowsingMasked?: boolean;
}

/**
 * The places of a form's bar, in order (D722 §1, §8, §11, D755 §1): Home, the libraries shown
 * (shownLibraryIds, of libraries' order and the favorites there is room for) and Libraries; then,
 * on a rail and a television's, Server for an admin, whose first page is what needs their
 * attention (the owner, 2026-12-16); and You, the person's own. A phone's tabs are Home, Libraries
 * and You: Server is a row of You's list there (accountRows, R81). Whoever's rights lack browsing has
 * no Home, library nor Libraries: the core refuses them each (D871 §12).
 */
export function navigationPlaces(
  form: NavigationForm,
  audience: NavigationAudience,
  libraries: { readonly order: LibraryOrder; readonly roomForFavorites: number },
): readonly NavigationPlace[] {
  const places: NavigationPlace[] =
    audience.isBrowsingMasked === true ? [] : browsingPlaces(form, libraries);
  if (audience.isAdmin && form !== "tabs") {
    places.push({ kind: "admin" });
  }
  places.push({ kind: "manage" });
  return places;
}

/** Home, the libraries shown and Libraries, in order (navigationPlaces). */
function browsingPlaces(
  form: NavigationForm,
  libraries: { readonly order: LibraryOrder; readonly roomForFavorites: number },
): NavigationPlace[] {
  const places: NavigationPlace[] = [{ kind: "home" }];
  for (const libraryId of shownLibraryIds(form, libraries.order, libraries.roomForFavorites)) {
    places.push({ kind: "library", libraryId });
  }
  places.push({ kind: "libraries" });
  return places;
}

/** A row of You's list: the person's own pages, and what is no page (D722 §9, D724 §4, R82). */
export type AccountRow =
  | "server"
  | "account"
  | "devices"
  | "thisDevice"
  | "libraryOrdering"
  | "uiGallery"
  | "reportProblem"
  | "about"
  | "signOut";

/** Who the account's rows are drawn for. */
export interface AccountAudience {
  readonly isAdmin: boolean;
  /** Whether the admin has the pages for development turned on. */
  readonly isShowingDeveloperPages: boolean;
  /** Whether anyone is signed in: the server refuses a problem's report from no one (D524 §2). */
  readonly isSignedIn: boolean;
  /** Whether their rights lack browsing (D871 §12): no Library order, whose page reads the libraries. */
  readonly isBrowsingMasked?: boolean;
}

/**
 * You's list, in order (D722 §10, R82, D830 K1): on a phone, Server first for an admin, the tabs
 * having no place for it (R81); Account, Devices, This device and Library order; the UI gallery
 * after them for a developer who does not administer, an admin finding it at the foot of Server's
 * list (D722 §9); for someone signed in, Report a problem; on a phone About, which a rail's and a
 * television's panel reach by its wordmark (the owner, 2026-12-16), a phone having no panel; and
 * last, for someone signed in, Sign out, which asks first and is never arrived on (D838 K70).
 */
export function accountRows(
  form: NavigationForm,
  audience: AccountAudience,
): readonly AccountRow[] {
  const isPhone = form === "tabs";
  const rows: AccountRow[] = isPhone && audience.isAdmin ? ["server"] : [];
  // Library order has a row of its own (the owner, 2026-12-16).
  rows.push("account", "devices", "thisDevice");
  if (audience.isBrowsingMasked !== true) {
    rows.push("libraryOrdering");
  }
  if (audience.isShowingDeveloperPages && !audience.isAdmin) {
    rows.push("uiGallery");
  }
  if (audience.isSignedIn) {
    rows.push("reportProblem");
  }
  if (isPhone) {
    rows.push("about");
  }
  if (audience.isSignedIn) {
    rows.push("signOut");
  }
  return rows;
}

/**
 * The admin's pages, Admin's own address first, at any of which Admin is the place the person is
 * at (D722 §9).
 */
const adminScreens: readonly Route["screen"][] = [
  "admin",
  "overview",
  "identify",
  "libraries",
  "library",
  "new-library",
  "files",
  "users",
  "user",
  "settings",
  "jobs",
  "failed-files",
  "system",
  "network",
  "update",
  "diagnostics",
];

/**
 * The first page of Admin's list, which Admin's own address opens in a window with room
 * (listed-pages-start.ts's firstPageOf).
 */
export const firstAdminPage: Route = { screen: "overview" };

/**
 * The first of the person's own pages, which Manage's own address opens in a window with room for
 * its list beside a page (D725 §1); a phone's is its list alone (listed-pages-start.ts's
 * firstPageOf).
 */
export const firstOwnPage: Route = { screen: "account" };

/** Whether screen is one of the person's own pages, which their list stands beside (own-frame.tsx). */
export function isOwnScreen(screen: Route["screen"], hasAdmin: boolean): boolean {
  return ownScreens.includes(screen) || (!hasAdmin && screen === "ui-gallery");
}

/**
 * Whether screen is one of Admin's, which its list stands beside (listed-pages-frame.tsx): an admin's
 * page, and the UI gallery for one who has Admin, who finds it at the list's end.
 */
export function isAdminScreen(screen: Route["screen"], hasAdmin: boolean): boolean {
  return adminScreens.includes(screen) || (hasAdmin && screen === "ui-gallery");
}

/**
 * The screens Admin's list names, each a page of its own (D830 K1): Activity and This machine are
 * Diagnostics' (K60), beneath it with its crumb.
 */
const listedScreens: readonly Route["screen"][] = [
  "overview",
  "libraries",
  "users",
  "network",
  "update",
  "ui-gallery",
];

/**
 * Whether route is a page Admin's list names, whose way up is the list itself: not a page beneath
 * one, a library's or a setting's, which has a trail of its own up to the page the list names.
 */
export function isListedByAdmin(route: Route): boolean {
  if (route.screen === "settings" || route.screen === "diagnostics") {
    return route.page === undefined;
  }
  return listedScreens.includes(route.screen);
}

/** The pages beneath This device: the timing of sound and Calibrate display. */
export const underThisDevice: readonly Route["screen"][] = [
  "sound-timing",
  "calibrate-display",
  "local-check-trial",
];

/** Whether route is a page Manage's list names: not one beneath This device. */
export function isListedByManage(route: Route): boolean {
  return !underThisDevice.includes(route.screen) && route.screen !== "manage";
}

/**
 * The person's own pages, Manage's own address first, at any of which Manage is the place the
 * person is at.
 */
const ownScreens: readonly Route["screen"][] = [
  "manage",
  "account",
  "devices",
  "this-device",
  ...underThisDevice,
  "your-libraries",
];

/**
 * Which of places the person at route is at, if any: Home at Home; in a library, its own place
 * when it is shown, else Libraries, which leads to it; Server at an admin's page, what needs
 * attention among them, and at the UI gallery for one who has Admin, or You where the form has no
 * Server, a phone's; You at the person's own pages, and at the gallery otherwise. Any other page, a title's or a person's, is at none.
 */
export function currentPlace(
  places: readonly NavigationPlace[],
  route: Route,
): NavigationPlace | undefined {
  const ofKind = (kind: NavigationPlace["kind"]): NavigationPlace | undefined =>
    places.find((place) => place.kind === kind);
  if (route.screen === "home") {
    return ofKind("home");
  }
  if (route.screen === "browse") {
    const own = places.find(
      (place) => place.kind === "library" && place.libraryId === route.library,
    );
    return own ?? ofKind("libraries");
  }
  if (route.screen === "ui-gallery") {
    return ofKind("admin") ?? ofKind("manage");
  }
  if (adminScreens.includes(route.screen)) {
    // A phone's admin reaches Server's pages through You (accountRows).
    return ofKind("admin") ?? ofKind("manage");
  }
  return ownScreens.includes(route.screen) ? ofKind("manage") : undefined;
}
