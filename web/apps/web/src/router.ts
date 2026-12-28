// SPDX-License-Identifier: MPL-2.0

import { linkKinds } from "@orpheum/sdk/link";

import { sectionOrder, settingsSectionPath } from "./settings-pages.ts";

/** A device's QR code as the phone scanned it: its code and its key's hash (D321). */
export interface Scanned {
  readonly code: string;
  readonly keyHash: string;
}

/**
 * The pages after the libraries one of the first-time pages (D527 §3), each at an address of its
 * own so a reload or Back returns to it: the libraries page is /welcome itself.
 */
export const welcomeSteps = ["discovery"] as const;

/** One of the first-time pages that follow the libraries one. */
export type WelcomeStep = (typeof welcomeSteps)[number];

/**
 * The order a library's list comes in (D349 §9.1): recorded and fileName, an other library's;
 * released, a film's release date or a series' first air date, films' and series' (D366 §1).
 */
export type LibrarySort = "name" | "added" | "recorded" | "fileName" | "released";

const librarySorts: readonly LibrarySort[] = ["name", "added", "recorded", "fileName", "released"];

/**
 * The way a sort runs (D366 §2): ascending, A to Z or oldest first; descending, Z to A or newest
 * first. A route without one runs its sort's own way, A to Z by a name and newest first by a date.
 */
export type SortOrder = "ascending" | "descending";

const sortOrders: readonly SortOrder[] = ["ascending", "descending"];

/**
 * A list's chips (search-by-more §4.3): a genre by its id, a decade by its first year
 * (1980 for the 1980s), and only what the person has not watched; each left out when not chosen.
 */
export interface ListFilters {
  readonly genre?: number;
  readonly decade?: number;
  readonly isUnwatchedOnly?: boolean;
}

/** What a list's address holds of it: its sort, its sort's way, its search, its chips. */
interface ListState extends ListFilters {
  readonly sort?: LibrarySort;
  readonly order?: SortOrder;
  readonly query?: string;
}

/**
 * Where a film's playback starts, which every way to it says, so none starts at the person's place
 * by leaving a position out (architecture audit 2026-12-05, item 6): where its person left it, which
 * the server answers by its resume thresholds; from 0:00 (an episode reached from the one beside it,
 * Play from the start); or at a given place (a cast's film taken over from where its receiver stood,
 * a place known to the page that opens it, an address's `at`). startPositionMsOf resolves it.
 */
export type PlayStart =
  | { readonly kind: "resume" }
  | { readonly kind: "fromStart" }
  | { readonly kind: "at"; readonly positionMs: number };

/** A start where the person left the film: the server's resume position. */
export const resumes: PlayStart = { kind: "resume" };

/** A start from the film's beginning, 0:00, wherever its person left it. */
export const fromTheStart: PlayStart = { kind: "fromStart" };

/** A start at positionMs, a place given; at 0, from the start, which an address says the same way. */
export function startAt(positionMs: number): PlayStart {
  return positionMs === 0 ? fromTheStart : { kind: "at", positionMs };
}

/**
 * A start at positionMs where a place is known, else where the person left the film: a cast's receiver
 * that said nothing of where it stood, a list that knows no resume position (D549 §3).
 */
export function startAtOrResume(positionMs: number | undefined): PlayStart {
  return positionMs === undefined ? resumes : startAt(positionMs);
}

/**
 * The position a start asks for, in ms: undefined for where the person left the film, which the
 * server's answer gives (its resumePositionMs), the one start the page cannot know before it asks.
 */
export function startPositionMsOf(start: PlayStart): number | undefined {
  switch (start.kind) {
    case "resume":
      return undefined;
    case "fromStart":
      return 0;
    case "at":
      return start.positionMs;
  }
}

/** Every screen the client shows, and what it needs from the address to show it. */
export type Route =
  | { readonly screen: "home" }
  | { readonly screen: "title"; readonly itemId: number }
  /** A series' page: its seasons, or one season's episodes (the owner, 2026-10-07: drill down). */
  | { readonly screen: "series-page"; readonly collectionId: number; readonly season?: number }
  /**
   * A file's Play page, starting where start says (PlayStart): at a place given, in place of where
   * the person last left the file, as a cast's remote playing here from where its receiver stood
   * (D337's §9 answers, Q5). With
   * shouldPlayHere, it plays on this device while it casts, not on the receiver: the remote's "Play on this
   * device instead" (D364 §4). With isPaused, it waits paused at its start: a cast's film taken over
   * from a receiver that had it paused (D385 §2). With itemId, the file plays as that title, the
   * one it was opened from: one file's bytes filed both as a film and as an episode play as the
   * episode from its series, with its Up next (B0 question 20).
   */
  | {
      readonly screen: "play";
      readonly fileId: number;
      readonly itemId?: number;
      readonly start: PlayStart;
      readonly shouldPlayHere?: true;
      readonly isPaused?: true;
    }
  /**
   * A library's page (D349 §9.1), the one place a library is browsed (D722): the library chosen
   * (undefined for none chosen yet, which the page itself resolves to the first reachable by name
   * and replaces the address with), its view (folders, an other library's; all else), the folder
   * shown in it, its sort, its search query and its chips, all in the address so Back and a reload
   * return to it. Its address is built by routeHref, never by hand (D227's reason).
   */
  | ({
      readonly screen: "browse";
      readonly library?: number;
      readonly view?: "folders";
      readonly folder?: string;
    } & ListState)
  | { readonly screen: "identify" }
  /** The admin's list of libraries, each leading to its own page to manage it (D361). */
  | { readonly screen: "libraries" }
  /** One library's page, where the admin manages it: its folders, its scans, deleting it (D361). */
  | { readonly screen: "library"; readonly libraryId: number }
  /** Creating a library, a page of its own (D361). */
  | { readonly screen: "new-library" }
  | { readonly screen: "files"; readonly libraryId: number }
  | { readonly screen: "about" }
  /** What the project and a server send, and to whom: readable signed out, linked from About. */
  | { readonly screen: "privacy" }
  /**
   * The first-time pages the first admin meets after being made (D527 §3): libraries, then
   * discovery (step "discovery"). No menu leads to them.
   */
  | { readonly screen: "welcome"; readonly step?: WelcomeStep }
  | {
      /**
       * Settings (D836): the short page, or Advanced settings beneath it, landing on one setting or
       * key where one is named, as a Needs you line or a link to a setting leads to it.
       */
      readonly screen: "settings";
      readonly page?: "advanced";
      readonly setting?: string;
    }
  /** The jobs, or arrived at the ended ones with State set to Failed (pages-spec-3). */
  | { readonly screen: "jobs"; readonly isFailedOnly?: true }
  /**
   * This machine (K64): the server and each machine's facts and parts, only the machine named where
   * node names one, as an Overview line of a machine leads to it (the plan's answer 6.3).
   */
  | { readonly screen: "system"; readonly node?: string }
  /**
   * Diagnostics (K60): its index, or one of its pages; Checks arrived at one of doctor's checks,
   * opened and focused, where one is named by its slug (systemCheckSlug), as an Overview line of a
   * finding leads to it (D831, K62).
   */
  | { readonly screen: "diagnostics"; readonly page?: DiagnosticsPage; readonly check?: string }
  /**
   * How devices reach the server, at home and from away, linking it to a discovery (D528 §1): named
   * Network (D538 §11), and reached at its old address too (moves).
   */
  | { readonly screen: "network" }
  /**
   * Updates and backups, for an admin (security-updates.md Part B, D835 §4): arrived at its Backups
   * part, its Back up now focused, where an Overview line of a backup leads (K11).
   */
  | { readonly screen: "update"; readonly part?: "backups" }
  /** Overview (K11): what needs the admin, in one list, and the server at a glance. */
  | { readonly screen: "overview" }
  /**
   * Admin, an admin's (D722 §9, at its own address by D725 §1): on a phone the list of its pages,
   * and in a wider window the first of them, the list standing beside every one.
   */
  | { readonly screen: "admin" }
  /**
   * Manage, the person's own pages (D724 §4, at this address by D725 §1): the first of them, the
   * list standing beside it where the form draws one.
   */
  | { readonly screen: "manage" }
  /** The admin's list of files that failed (D583). */
  | { readonly screen: "failed-files" }
  | { readonly screen: "users" }
  | { readonly screen: "user"; readonly userId: number }
  /** Someone a title credits, cast or crew, and the titles that credit them (D416 §4). */
  | { readonly screen: "person"; readonly personId: number }
  /** One's account: who is signed in, and what they do as themselves everywhere (D838 K71). */
  | { readonly screen: "account" }
  /**
   * One's devices and the ways to add one (D838 K72); with scanned, a device's QR code was scanned,
   * to activate it here (D321).
   */
  | { readonly screen: "devices"; readonly scanned?: Scanned }
  | { readonly screen: "this-device" }
  /** The person's own order of their libraries and what shows on Home (your-libraries.tsx). */
  | { readonly screen: "your-libraries" }
  /** This device's sound timing test, which sets its sound offset (the owner, 2026-11-06). */
  | { readonly screen: "sound-timing" }
  /** This television's Calibrate display, which sets its four margins (D814). */
  | { readonly screen: "calibrate-display" }
  /** The browser check's trial (same-network.md §3.7), by its address alone, to go once it has chosen. */
  | { readonly screen: "local-check-trial" }
  | { readonly screen: "register" }
  | { readonly screen: "together" }
  | { readonly screen: "watch-together" }
  /**
   * An address of the casting page D384 §2 took away, as a history entry may hold one: shown as the
   * Play page of the film the cast plays, else home (old-addresses.tsx).
   */
  | { readonly screen: "casting" }
  /** A cast's receiver between videos: full screen, ready, controlled from the sender (D364 §5). */
  | { readonly screen: "cast-ready" }
  /** The client's own parts with made-up data, for seeing how they look; no menu leads to it. */
  | { readonly screen: "ui-gallery" }
  | { readonly screen: "not-found" };

/** Diagnostics' pages beneath its index (K60), each at /diagnostics/<page>. */
const diagnosticsPages = [
  "checks",
  "problem-reports",
  "unexplained-failures",
  "resource-use",
  "debug-tools",
] as const;
/** One of Diagnostics' pages beneath its index. */
export type DiagnosticsPage = (typeof diagnosticsPages)[number];

/** Where an item of a kind leads: a series' page, else a title's (a film, an episode, an extra). */
export function itemRoute(kind: string, id: number): Route {
  return kind === "series"
    ? { screen: "series-page", collectionId: id }
    : { screen: "title", itemId: id };
}

/** One address shape: a pattern over the path, and the route its match names. */
interface Shape {
  readonly pattern: RegExp;
  readonly toRoute: (id: number, search: URLSearchParams) => Route;
}

// An id is a positive whole number; anything else names no item.
const shapes: readonly Shape[] = [
  { pattern: /^\/$/u, toRoute: () => ({ screen: "home" }) },
  { pattern: /^\/titles\/([1-9]\d{0,15})$/u, toRoute: (itemId) => ({ screen: "title", itemId }) },
  {
    pattern: /^\/series\/([1-9]\d{0,15})$/u,
    toRoute: (collectionId, search) => {
      const season = Number(search.get("season") ?? "-1");
      return Number.isInteger(season) && season >= 0 && season < 10_000
        ? { screen: "series-page", collectionId, season }
        : { screen: "series-page", collectionId };
    },
  },
  { pattern: /^\/play\/([1-9]\d{0,15})$/u, toRoute: (fileId, search) => playRoute(fileId, search) },
  { pattern: /^\/browse\/?$/u, toRoute: (_, search) => browseRoute(search) },
  { pattern: /^\/identify\/?$/u, toRoute: () => ({ screen: "identify" }) },
  { pattern: /^\/libraries\/?$/u, toRoute: () => ({ screen: "libraries" }) },
  { pattern: /^\/libraries\/new\/?$/u, toRoute: () => ({ screen: "new-library" }) },
  {
    pattern: /^\/libraries\/([1-9]\d{0,15})\/?$/u,
    toRoute: (libraryId) => ({ screen: "library", libraryId }),
  },
  {
    pattern: /^\/libraries\/([1-9]\d{0,15})\/files$/u,
    toRoute: (libraryId) => ({ screen: "files", libraryId }),
  },
  { pattern: /^\/about\/?$/u, toRoute: () => ({ screen: "about" }) },
  { pattern: /^\/privacy\/?$/u, toRoute: () => ({ screen: "privacy" }) },
  { pattern: /^\/welcome\/?$/u, toRoute: () => ({ screen: "welcome" }) },
  ...welcomeSteps.map((step) => ({
    pattern: new RegExp(`^/welcome/${step}/?$`, "u"),
    toRoute: (): Route => ({ screen: "welcome", step }),
  })),
  { pattern: /^\/settings\/?$/u, toRoute: settingsRoute(undefined) },
  { pattern: /^\/settings\/advanced\/?$/u, toRoute: settingsRoute("advanced") },
  {
    pattern: /^\/jobs\/?$/u,
    toRoute: (_: number, search: URLSearchParams): Route =>
      search.get("state") === "failed"
        ? { screen: "jobs", isFailedOnly: true }
        : { screen: "jobs" },
  },
  { pattern: /^\/failed-files\/?$/u, toRoute: () => ({ screen: "failed-files" }) },
  {
    pattern: /^\/system\/?$/u,
    toRoute: (_: number, search: URLSearchParams): Route => {
      const node = search.get("node") ?? "";
      return node === "" ? { screen: "system" } : { screen: "system", node };
    },
  },
  { pattern: /^\/network\/?$/u, toRoute: () => ({ screen: "network" }) },
  {
    pattern: /^\/update\/?$/u,
    toRoute: (_: number, search: URLSearchParams): Route =>
      search.get("part") === "backups"
        ? { screen: "update", part: "backups" }
        : { screen: "update" },
  },
  { pattern: /^\/overview\/?$/u, toRoute: () => ({ screen: "overview" }) },
  { pattern: /^\/diagnostics\/?$/u, toRoute: () => ({ screen: "diagnostics" }) },
  ...diagnosticsPages.map((page) => ({
    pattern: new RegExp(`^/diagnostics/${page}/?$`, "u"),
    toRoute: (_: number, search: URLSearchParams): Route => {
      const check = page === "checks" ? (search.get("check") ?? "") : "";
      return check === ""
        ? { screen: "diagnostics", page }
        : { screen: "diagnostics", page, check };
    },
  })),
  { pattern: /^\/admin\/?$/u, toRoute: () => ({ screen: "admin" }) },
  { pattern: /^\/manage\/?$/u, toRoute: () => ({ screen: "manage" }) },
  { pattern: /^\/users\/?$/u, toRoute: () => ({ screen: "users" }) },
  { pattern: /^\/users\/([1-9]\d{0,15})$/u, toRoute: (userId) => ({ screen: "user", userId }) },
  {
    pattern: /^\/people\/([1-9]\d{0,15})$/u,
    toRoute: (personId) => ({ screen: "person", personId }),
  },
  { pattern: /^\/account\/?$/u, toRoute: () => ({ screen: "account" }) },
  { pattern: /^\/devices\/?$/u, toRoute: (_, search) => devicesRoute(search) },
  { pattern: /^\/this-device\/?$/u, toRoute: () => ({ screen: "this-device" }) },
  { pattern: /^\/your-libraries\/?$/u, toRoute: () => ({ screen: "your-libraries" }) },
  {
    pattern: /^\/this-device\/sound-timing\/?$/u,
    toRoute: () => ({ screen: "sound-timing" }),
  },
  {
    pattern: /^\/this-device\/calibrate-display\/?$/u,
    toRoute: () => ({ screen: "calibrate-display" }),
  },
  {
    pattern: /^\/this-device\/local-check-trial\/?$/u,
    toRoute: () => ({ screen: "local-check-trial" }),
  },
  // A link's path is one letter, in either case, as a QR in upper case holds it (D776 §1, §3): a
  // registration link's and a person's own link's register; a Watch Together invite's joins, at
  // /together, the page's own address for the session it joins.
  { pattern: /^\/[rs]\/?$/iu, toRoute: () => ({ screen: "register" }) },
  { pattern: /^\/t\/?$/iu, toRoute: () => ({ screen: "together" }) },
  { pattern: /^\/together\/?$/u, toRoute: () => ({ screen: "together" }) },
  { pattern: /^\/watch-together\/?$/u, toRoute: () => ({ screen: "watch-together" }) },
  { pattern: /^\/casting\/?$/u, toRoute: () => ({ screen: "casting" }) },
  { pattern: /^\/cast-ready\/?$/u, toRoute: () => ({ screen: "cast-ready" }) },
  { pattern: /^\/ui-gallery\/?$/u, toRoute: () => ({ screen: "ui-gallery" }) },
];

/**
 * The Play page's route, with the title it plays as (`item`, a positive whole number), where it
 * starts, `at` in ms, where the address says a whole number, else where the person left it, whether it plays here while the device
 * casts (`here`), and whether it waits paused there (`paused`).
 */
function playRoute(fileId: number, search: URLSearchParams): Route {
  const at = search.get("at") ?? "";
  const item = search.get("item") ?? "";
  return {
    screen: "play",
    fileId,
    ...(/^[1-9]\d{0,15}$/u.test(item) ? { itemId: Number(item) } : {}),
    start: /^\d{1,12}$/u.test(at) ? startAt(Number(at)) : resumes,
    ...(search.get("here") === "1" ? { shouldPlayHere: true } : {}),
    ...(search.get("paused") === "1" ? { isPaused: true } : {}),
  };
}

/** A library id from the address: a positive whole number, else undefined (not a library). */
function libraryIdOf(raw: string): number | undefined {
  return /^[1-9]\d{0,15}$/u.test(raw) ? Number(raw) : undefined;
}

/**
 * A library's page's route, read from its address: a library's id, or undefined for none chosen yet
 * (the page itself picks the first reachable by name, and replaces the address with it, D349 §9.1
 * point 2). Anything else is none chosen, "all" among it, the every-library list D722 took away.
 */
function browseRoute(search: URLSearchParams): Route {
  const library = libraryIdOf(search.get("library") ?? "");
  const view = search.get("view") === "folders" ? "folders" : undefined;
  const folder = search.get("folder") ?? undefined;
  return {
    screen: "browse",
    ...(library === undefined ? {} : { library }),
    ...(view === undefined ? {} : { view }),
    ...(folder === undefined ? {} : { folder }),
    ...listState(search),
  };
}

/** A list's state, read from its address: each part only when the address names it. */
function listState(search: URLSearchParams): ListState {
  const sort = librarySorts.find((candidate) => candidate === search.get("sort"));
  const order = sortOrders.find((candidate) => candidate === search.get("order"));
  const query = search.get("query") ?? "";
  return {
    ...(sort === undefined ? {} : { sort }),
    ...(order === undefined ? {} : { order }),
    ...(query === "" ? {} : { query }),
    ...listFilters(search),
  };
}

/**
 * The chips an address names: a genre a positive whole number, a decade a year ending in 0 from 1800
 * to 2990, unwatched only as 1; anything else names none.
 */
function listFilters(search: URLSearchParams): ListFilters {
  const genre = search.get("genre") ?? "";
  const decade = search.get("decade") ?? "";
  return {
    ...(/^[1-9]\d{0,15}$/u.test(genre) ? { genre: Number(genre) } : {}),
    ...(/^(?:1[89]|2\d)\d0$/u.test(decade) ? { decade: Number(decade) } : {}),
    ...(search.get("unwatched") === "1" ? { isUnwatchedOnly: true } : {}),
  };
}

/** The devices' route, with the scanned code its address carries, if both its parts are there. */
function devicesRoute(search: URLSearchParams): Route {
  const code = search.get("code") ?? "";
  const keyHash = search.get("key") ?? "";
  return code === "" || keyHash === ""
    ? { screen: "devices" }
    : { screen: "devices", scanned: { code, keyHash } };
}

/** What reads a Settings page's address: the page, landing on the setting its query names. */
function settingsRoute(page: "advanced" | undefined): Shape["toRoute"] {
  return (_: number, search: URLSearchParams): Route => {
    const setting = search.get("setting") ?? "";
    return {
      screen: "settings",
      ...(page === undefined ? {} : { page }),
      ...(setting === "" ? {} : { setting }),
    };
  };
}

/**
 * An address a page had before it moved, where it is now, and whether its query goes along; with
 * whenQueryHas, only an address whose query has that part moves.
 */
interface Move {
  readonly pattern: RegExp;
  readonly to: string;
  readonly hasItsQuery: boolean;
  readonly whenQueryHas?: string;
}

/**
 * Every moved address, each read as where it leads (parseRoute) and replaced by it in the address
 * shown (navigation.ts's createNavigation), so a bookmark made there is of where the page is now.
 */
const moves: readonly Move[] = [
  // D538 §11: Remote access is Network.
  { pattern: /^\/remote-access\/?$/u, to: "/network", hasItsQuery: true },
  // D722: Films and Series are gone, each library browsed on its own page; a bookmark of either
  // leads Home, its sort and chips dropped, as they named no library. The owner deletes these two
  // lines some weeks after D722 (2026-12-14), when no bookmark of them is left to meet.
  { pattern: /^\/films\/?$/u, to: "/", hasItsQuery: false },
  { pattern: /^\/series\/?$/u, to: "/", hasItsQuery: false },
  // D836: Keys and passwords are the short page's Services; a section's page is its heading in
  // Advanced settings, an old link landing on the setting it names.
  { pattern: /^\/settings\/keys\/?$/u, to: "/settings", hasItsQuery: true },
  ...sectionOrder.map((section) => ({
    pattern: new RegExp(`^/settings/${settingsSectionPath(section)}/?$`, "u"),
    to: "/settings/advanced",
    hasItsQuery: true,
  })),
  // D838 K72: a device's scanned code is added on Devices. The QR code a television shows names
  // /account?code=…&key=… (loader-activate.tsx), which stays so that the codes on screens today
  // keep working; Account without a code stays Account.
  { pattern: /^\/account\/?$/u, to: "/devices", hasItsQuery: true, whenQueryHas: "code" },
  // D838 K70: Switch user or sign out is gone; Sign out is You's last row, Switch household Account's.
  { pattern: /^\/switch-user\/?$/u, to: "/account", hasItsQuery: false },
  // Slice 6b (D831, K60): Needs attention is Overview; Developer is Diagnostics' Debug tools; a
  // System page's check is at Diagnostics' Checks, System without one staying This machine.
  { pattern: /^\/needs-attention\/?$/u, to: "/overview", hasItsQuery: false },
  { pattern: /^\/developer\/?$/u, to: "/diagnostics/debug-tools", hasItsQuery: false },
  {
    pattern: /^\/system\/?$/u,
    to: "/diagnostics/checks",
    hasItsQuery: true,
    whenQueryHas: "check",
  },
];

/**
 * Where a page is now, its path and the query that goes along, for an address it had before it
 * moved; else undefined.
 */
export function movedPath(pathname: string, search: string): string | undefined {
  const query = new URLSearchParams(search);
  const move = moves.find(
    (candidate) =>
      candidate.pattern.test(pathname) &&
      (candidate.whenQueryHas === undefined || query.has(candidate.whenQueryHas)),
  );
  if (move === undefined) {
    return undefined;
  }
  return move.hasItsQuery ? move.to + search : move.to;
}

/** The route an address names; an address the client does not know is not-found, never a guess. */
export function parseRoute(pathname: string, search: string): Route {
  const moved = movedPath(pathname, search);
  if (moved !== undefined) {
    return routeOfHref(moved);
  }
  for (const shape of shapes) {
    const match = shape.pattern.exec(pathname);
    if (match !== null) {
      return shape.toRoute(Number(match[1] ?? "0"), new URLSearchParams(search));
    }
  }
  return { screen: "not-found" };
}

/** The address of a route whose query carries its state, or undefined for another. */
function queryRouteHref(route: Route): string | undefined {
  if (route.screen === "devices" && route.scanned !== undefined) {
    const query = new URLSearchParams({ code: route.scanned.code, key: route.scanned.keyHash });
    return `/devices?${query.toString()}`;
  }
  if (route.screen === "browse") {
    return browseRouteHref(route);
  }
  if (route.screen === "play") {
    return playRouteHref(route);
  }
  return undefined;
}

/** A film's player's address: the title it plays as, where it starts, whether here, whether paused. */
function playRouteHref(route: Extract<Route, { screen: "play" }>): string {
  const query = new URLSearchParams();
  if (route.itemId !== undefined) {
    query.set("item", String(route.itemId));
  }
  const positionMs = startPositionMsOf(route.start);
  if (positionMs !== undefined) {
    query.set("at", String(Math.round(positionMs)));
  }
  if (route.shouldPlayHere === true) {
    query.set("here", "1");
  }
  if (route.isPaused === true) {
    query.set("paused", "1");
  }
  const asString = query.toString();
  return `/play/${String(route.fileId)}${asString === "" ? "" : `?${asString}`}`;
}

/** A list's sort, its way, its search and its chips as an address's query: a library's page's. */
function listStateQuery(state: ListState, query = new URLSearchParams()): URLSearchParams {
  if (state.sort !== undefined) {
    query.set("sort", state.sort);
  }
  if (state.order !== undefined) {
    query.set("order", state.order);
  }
  if (state.query !== undefined && state.query !== "") {
    query.set("query", state.query);
  }
  if (state.genre !== undefined) {
    query.set("genre", String(state.genre));
  }
  if (state.decade !== undefined) {
    query.set("decade", String(state.decade));
  }
  if (state.isUnwatchedOnly === true) {
    query.set("unwatched", "1");
  }
  return query;
}

/** The Libraries page's address, holding what it shows (D349 §9.1 point 2). */
function browseRouteHref(route: Route & { readonly screen: "browse" }): string {
  const query = new URLSearchParams();
  if (route.library !== undefined) {
    query.set("library", String(route.library));
  }
  if (route.view !== undefined) {
    query.set("view", route.view);
  }
  if (route.folder !== undefined) {
    query.set("folder", route.folder);
  }
  listStateQuery(route, query);
  const asString = query.toString();
  return asString === "" ? "/browse" : `/browse?${asString}`;
}

/** The address of a library's own page, of its files, or of creating one (D361); else undefined. */
function libraryRouteHref(route: Route): string | undefined {
  if (route.screen === "library") {
    return `/libraries/${String(route.libraryId)}`;
  }
  if (route.screen === "files") {
    return `/libraries/${String(route.libraryId)}/files`;
  }
  return route.screen === "new-library" ? "/libraries/new" : undefined;
}

/** The address of a first-time page, or undefined for another route. */
function welcomeRouteHref(route: Route): string | undefined {
  if (route.screen !== "welcome") {
    return undefined;
  }
  return route.step === undefined ? "/welcome" : `/welcome/${route.step}`;
}

/** The address of one of Settings' pages, or undefined for another route or Settings alone. */
function settingsRouteHref(route: Route): string | undefined {
  if (route.screen !== "settings" || (route.page === undefined && route.setting === undefined)) {
    return undefined;
  }
  const path = route.page === undefined ? "/settings" : `/settings/${route.page}`;
  return route.setting === undefined
    ? path
    : `${path}?${new URLSearchParams({ setting: route.setting }).toString()}`;
}

/** The failed jobs' address, or undefined for another route or every job. */
function failedJobsHref(route: Route): string | undefined {
  return route.screen === "jobs" && route.isFailedOnly === true ? "/jobs?state=failed" : undefined;
}

/** The address of This machine at one machine, or undefined for another route or every machine. */
function systemNodeHref(route: Route): string | undefined {
  return route.screen === "system" && route.node !== undefined
    ? `/system?${new URLSearchParams({ node: route.node }).toString()}`
    : undefined;
}

/** The address of one of Diagnostics' pages, at a check of Checks where one is named. */
function diagnosticsPageHref(route: Route): string | undefined {
  if (route.screen !== "diagnostics" || route.page === undefined) {
    return undefined;
  }
  const path = `/diagnostics/${route.page}`;
  return route.check === undefined
    ? path
    : `${path}?${new URLSearchParams({ check: route.check }).toString()}`;
}

/** The address of Updates and backups at its Backups part, or undefined for another route. */
function updateBackupsHref(route: Route): string | undefined {
  return route.screen === "update" && route.part === "backups" ? "/update?part=backups" : undefined;
}

/**
 * The name of one of doctor's checks as an address and an element's id carry it: its words in
 * lower case, each run of anything else one hyphen.
 */
export function systemCheckSlug(check: string): string {
  return check
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");
}

/**
 * The address of a first-time page, of Settings', of the failed jobs, of This machine at a machine,
 * of one of Diagnostics' pages or of a page under This device, or undefined for another.
 */
function pageRouteHref(route: Route): string | undefined {
  return (
    welcomeRouteHref(route) ??
    settingsRouteHref(route) ??
    failedJobsHref(route) ??
    systemNodeHref(route) ??
    diagnosticsPageHref(route) ??
    updateBackupsHref(route) ??
    thisDevicePageHref(route)
  );
}

/** The address of a page under This device: its sound timing test, Calibrate display or the check's trial. */
function thisDevicePageHref(route: Route): string | undefined {
  if (route.screen === "sound-timing") {
    return "/this-device/sound-timing";
  }
  if (route.screen === "local-check-trial") {
    return "/this-device/local-check-trial";
  }
  return route.screen === "calibrate-display" ? "/this-device/calibrate-display" : undefined;
}

/** The screens at the site's root: home, and an address that names nothing, which goes there. */
const rootScreens: ReadonlySet<Route["screen"]> = new Set(["home", "not-found"]);

/** The route an address of this app's names, a path with its query: routeHref's inverse. */
export function routeOfHref(href: string): Route {
  const url = new URL(href, "http://orpheum.invalid");
  return parseRoute(url.pathname, url.search);
}

/** The address of a route: what parseRoute reads back as the same route. */
export function routeHref(route: Route): string {
  const withQuery = queryRouteHref(route);
  if (withQuery !== undefined) {
    return withQuery;
  }
  if (route.screen === "title") {
    return `/titles/${String(route.itemId)}`;
  }
  if (route.screen === "series-page") {
    const season = route.season === undefined ? "" : `?season=${String(route.season)}`;
    return `/series/${String(route.collectionId)}${season}`;
  }
  if (route.screen === "user") {
    return `/users/${String(route.userId)}`;
  }
  if (route.screen === "person") {
    return `/people/${String(route.personId)}`;
  }
  const library = libraryRouteHref(route);
  if (library !== undefined) {
    return library;
  }
  const page = pageRouteHref(route);
  if (page !== undefined) {
    return page;
  }
  return rootScreens.has(route.screen) ? "/" : screenPath(route.screen);
}

/** The path of a screen named by its name alone: its own name, but a link's page's, its letter (D776 §1). */
function screenPath(screen: Route["screen"]): string {
  return screen === "register" ? `/${linkKinds.register}` : `/${screen}`;
}
