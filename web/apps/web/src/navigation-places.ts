// SPDX-License-Identifier: MPL-2.0

import type { Route } from "./router.ts";

/*
 * What the navigation holds (D722): its form, the places in it and which of them the person is at,
 * each a plain function of what it is given, so the rail, the tabs and a television's rail are
 * drawings of one answer and none works it out for itself. Nothing here reads the window or the
 * user agent: the form's caller asks input-mode.ts and phone-width.ts.
 */

/**
 * The navigation's form (D722 §1): a rail at the left with a panel over the content, a phone's
 * bar of tabs at the bottom with a drawer, or a television's rail without names.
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
 * The form for a device: a television's whatever its width, else tabs at a phone's width and the
 * rail at any wider (D722 §1), so a phone on its side has the rail.
 */
export function navigationForm(device: {
  readonly isTelevision: boolean;
  readonly isPhoneWidth: boolean;
}): NavigationForm {
  if (device.isTelevision) {
    return "television";
  }
  return device.isPhoneWidth ? "tabs" : "rail";
}

/** A person's order of the libraries they reach, the first favoriteCount their favorites (D722 §4). */
export interface LibraryOrder {
  readonly libraryIds: readonly number[];
  readonly favoriteCount: number;
}

/** The most favorites a rail shows, however tall it is (D722 §4): a justified constant, the owner's. */
const mostRailFavorites = 5;

/**
 * The most libraries a phone's bar holds as tabs, beside Menu and Home in its five places (D722 §1,
 * the handoff's tab rule): a justified constant, the owner's.
 */
const mostLibraryTabs = 3;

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
 * The libraries the navigation shows as places of their own, in the person's order. A rail's and a
 * television's are the first favorites, as many as roomForFavorites (favoritesRoom). A phone's tabs
 * are every library the person reaches while there are three at most, favorite or not; with more,
 * their first two favorites, the third place being Libraries (hasLibrariesPlace).
 */
export function shownLibraryIds(
  form: NavigationForm,
  order: LibraryOrder,
  roomForFavorites: number,
): readonly number[] {
  const favorites = order.libraryIds.slice(0, Math.max(0, order.favoriteCount));
  if (form !== "tabs") {
    return favorites.slice(0, Math.max(0, Math.min(mostRailFavorites, roomForFavorites)));
  }
  return order.libraryIds.length <= mostLibraryTabs
    ? order.libraryIds
    : favorites.slice(0, mostLibraryTabs - 1);
}

/**
 * Whether the form has a Libraries place: a rail's and a television's always, as its list is where
 * favorites and their order change; a phone's tabs only when not every library is a tab, the
 * drawer's Libraries row opening the list otherwise.
 */
export function hasLibrariesPlace(form: NavigationForm, order: LibraryOrder): boolean {
  return form !== "tabs" || order.libraryIds.length > mostLibraryTabs;
}

/** One place in the navigation's bar: the rail's items below Menu, or the tabs after it. */
export type NavigationPlace =
  | { readonly kind: "home" }
  | { readonly kind: "library"; readonly libraryId: number }
  /** The list of the person's libraries, which leads to those not shown. */
  | { readonly kind: "libraries" }
  /** What needs an admin's attention, there only while something does (D722 §8). */
  | { readonly kind: "attention" }
  /** The admin's pages (D722 §9). */
  | { readonly kind: "manage" }
  /** The person's own pages, named Manage (D724 §4). */
  | { readonly kind: "account" };

/** Who the navigation is drawn for. */
export interface NavigationAudience {
  readonly isAdmin: boolean;
  /** Whether anything needs an admin's attention now, a waiting update included (D722 §8). */
  readonly needsAttention: boolean;
}

/**
 * The places of a form's bar, in order (D722 §1, §8, §11): Home, the libraries shown
 * (shownLibraryIds, of libraries' order and the favorites there is room for), Libraries where the
 * form has it; then, on a rail, Attention for an admin while
 * something needs it, Manage for an admin and Account; on a television Account alone, no admin's
 * page being listed there. A phone's tabs end at the libraries: the rest is in its drawer.
 */
export function navigationPlaces(
  form: NavigationForm,
  audience: NavigationAudience,
  libraries: { readonly order: LibraryOrder; readonly roomForFavorites: number },
): readonly NavigationPlace[] {
  const places: NavigationPlace[] = [{ kind: "home" }];
  for (const libraryId of shownLibraryIds(form, libraries.order, libraries.roomForFavorites)) {
    places.push({ kind: "library", libraryId });
  }
  if (hasLibrariesPlace(form, libraries.order)) {
    places.push({ kind: "libraries" });
  }
  if (form === "tabs") {
    return places;
  }
  if (form === "rail" && audience.isAdmin) {
    if (audience.needsAttention) {
      places.push({ kind: "attention" });
    }
    places.push({ kind: "manage" });
  }
  places.push({ kind: "account" });
  return places;
}

/** A row of the person's own, in the list of their pages and a phone's drawer (D722 §9, D724 §4). */
export type AccountRow =
  | "account"
  | "thisDevice"
  | "about"
  | "uiGallery"
  | "reportProblem"
  | "switchHousehold"
  | "signOut";

/** Who the account's rows are drawn for. */
export interface AccountAudience {
  readonly isAdmin: boolean;
  /** Whether the admin has the pages for development turned on. */
  readonly showsDeveloperPages: boolean;
  /** Whether the person signed in through a household they can leave for another (D308 §8). */
  readonly canSwitchHousehold: boolean;
  /** Whether anyone is signed in: the server refuses a problem's report from no one (D524 §2). */
  readonly isSignedIn: boolean;
}

/**
 * The account's rows, in order. A television's are This device and Account (the handoff's panel).
 * Elsewhere (D722 §10): Account, This device, About, Report a problem for someone signed in, Switch
 * household where the person can, and Sign out; the UI gallery stands after About for a developer who does not
 * administer, an admin finding it at the foot of Manage (D722 §9).
 */
export function accountRows(
  form: NavigationForm,
  audience: AccountAudience,
): readonly AccountRow[] {
  if (form === "television") {
    return ["thisDevice", "account"];
  }
  const rows: AccountRow[] = ["account", "thisDevice", "about"];
  if (audience.showsDeveloperPages && !audience.isAdmin) {
    rows.push("uiGallery");
  }
  if (audience.isSignedIn) {
    rows.push("reportProblem");
  }
  if (audience.canSwitchHousehold) {
    rows.push("switchHousehold");
  }
  rows.push("signOut");
  return rows;
}

/**
 * The admin's pages, Manage's own first, at any of which Manage is the place the person is at
 * (D722 §9).
 */
const manageScreens: readonly Route["screen"][] = [
  "manage",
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
];

/** The first page of Manage's list, which Manage's own address opens in a window with room. */
export const firstManagePage: Route = { screen: "identify" };

/** Whether screen is one of the person's own pages, which their list stands beside (own-frame.tsx). */
export function isOwnScreen(screen: Route["screen"], hasManage: boolean): boolean {
  return accountScreens.includes(screen) || (!hasManage && screen === "ui-gallery");
}

/**
 * Whether screen is one of Manage's, which its list stands beside (manage-frame.tsx): an admin's
 * page, and the UI gallery for one who has Manage, who finds it at the list's end.
 */
export function isManageScreen(screen: Route["screen"], hasManage: boolean): boolean {
  return manageScreens.includes(screen) || (hasManage && screen === "ui-gallery");
}

/** The screens Manage's list names, each a page of its own. */
const listedScreens: readonly Route["screen"][] = [
  "identify",
  "libraries",
  "users",
  "jobs",
  "failed-files",
  "system",
  "network",
  "update",
  "ui-gallery",
];

/**
 * Whether route is a page Manage's list names, whose way up is the list itself: not a page beneath
 * one, a library's or a setting's, which has a trail of its own up to the page the list names.
 */
export function isListedByManage(route: Route): boolean {
  if (route.screen === "settings") {
    return route.page === undefined;
  }
  return listedScreens.includes(route.screen);
}

/** The person's own pages, at any of which Account is the place the person is at. */
const accountScreens: readonly Route["screen"][] = [
  "account",
  "this-device",
  "sound-timing",
  "about",
];

/**
 * Which of places the person at route is at, if any: Home at Home; in a library, its own place
 * when it is shown, else Libraries, which leads to it; Attention at what needs attention; Manage at
 * an admin's page, and at the UI gallery for one who has Manage; Account at the person's own pages
 * and at the gallery otherwise. Any other page, a title's or a person's, is at none.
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
  if (route.screen === "needs-attention") {
    return ofKind("attention") ?? ofKind("manage");
  }
  if (route.screen === "ui-gallery") {
    return ofKind("manage") ?? ofKind("account");
  }
  if (manageScreens.includes(route.screen)) {
    return ofKind("manage");
  }
  return accountScreens.includes(route.screen) ? ofKind("account") : undefined;
}
