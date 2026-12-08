// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { sortedLibraries, type LibraryBody } from "./libraries-reached.ts";
import { chipsOf } from "./list-filters.ts";
import type { Navigation } from "./navigation.ts";
import type { LibrarySort, ListFilters, Route, SortOrder } from "./router.ts";
import type { Resource } from "./use-resource.ts";

// The Libraries page's address (library-browse.tsx LibraryBrowse): what it shows, read from its
// route, the route for a change, and the first library put in it when it names none.

/** What the page shows, read from its route (app.tsx), with what changed when a person chooses. */
export interface BrowseState {
  readonly library: number | "all" | undefined;
  readonly view: "folders" | undefined;
  readonly folder: string | undefined;
  readonly sort: LibrarySort | undefined;
  /** The way the sort runs; undefined for its own (D366 §2). */
  readonly order?: SortOrder | undefined;
  readonly query: string;
  /** The chips, a films' or a series' library's alone, none when left out (D417 §1). */
  readonly filters?: ListFilters | undefined;
}

/** The route for state, with overrides: a key given as undefined clears it, left out keeps it. */
export function routeFor(state: BrowseState, overrides: Partial<BrowseState>): Route {
  const next = { ...state, ...overrides };
  return {
    screen: "browse",
    ...(next.library === undefined ? {} : { library: next.library }),
    ...(next.view === undefined ? {} : { view: next.view }),
    ...(next.folder === undefined ? {} : { folder: next.folder }),
    ...(next.sort === undefined ? {} : { sort: next.sort }),
    ...(next.order === undefined ? {} : { order: next.order }),
    ...(next.query === "" ? {} : { query: next.query }),
    ...chipsOf(next.filters ?? {}),
  };
}

/**
 * Puts the first library, by name, in the address the moment the page is visited with none in it
 * (D349 §9.1 point 1), so Back and a reload keep it. The page has drawn it already, chosen as it
 * drew (withFirstLibrary): chosen here, the page drew and asked for no library first, then again for
 * the first (the late-redraws audit, 2026-11-28). Nothing is asked for, or
 * shown, under a kind guessed before the library's own is known: the page waits for the libraries
 * to load (Loaded, in LibraryBrowse) before it resolves a kind, sort or view from any of them.
 */
export function useAutoSelectFirstLibrary(
  state: BrowseState,
  libraries: Resource<readonly LibraryBody[]>,
  navigation: Navigation,
): void {
  useEffect(() => {
    if (state.library !== undefined || libraries.state !== "loaded") {
      return;
    }
    const first = sortedLibraries(libraries.value)[0];
    if (first !== undefined) {
      navigation.replace(routeFor(state, { library: first.id }));
    }
  }, [state, libraries, navigation]);
}
