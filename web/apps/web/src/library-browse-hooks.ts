// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of library-browse.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useCallback } from "react";
import { listsKept } from "./browse-hooks.ts";
import type { LibrarySort, ListFilters, SortOrder } from "./router.ts";
import { routeFor, type BrowseState } from "./library-browse-route.ts";
import {
  chipsOf,
  filtersQuery,
  kindsQuery,
  type ChipsKind,
  type Genre,
  type ListedKind,
  type ListCriteria,
} from "./list-filters.ts";
import { useListCriteria, type ShownCriteria } from "./list-criteria.ts";
import { useServices } from "./services.ts";
import { isSameChoice, orderQuery, type SortChoice } from "./sort-choices.ts";
import { useItemsPages, type ItemsQuery, type Entry } from "./items-pages.ts";
import type { Pages } from "./use-pages.ts";

/** A subfolder of an other library's folder, as the server sends it. */

/** Which titles a list asks for: a library's own kind, or every kind for a kind this client does not know. */
export type TitlesKind = ListedKind;

/**
 * What the address changes for a list's criteria: its text trimmed and its chips; its sort and way
 * only where another is chosen than the page's, so a list on its own sort keeps an address naming
 * none.
 */
function criteriaOverrides(criteria: ListCriteria, resolved: SortChoice): Partial<BrowseState> {
  const { choice } = criteria;
  return {
    query: criteria.query.trim(),
    filters: criteria.filters,
    ...(isSameChoice(choice, resolved)
      ? {}
      : { sort: choice.sort, order: orderQuery(choice).order }),
  };
}

/** The kind whose genres a library's chips offer: a films' or a series' library's alone. */
function chipsKindOf(kind: TitlesKind): ChipsKind | undefined {
  return kind === "film" || kind === "series" ? kind : undefined;
}

/** What a library chosen settles for the page: its kind, sort and view. */
export interface ResolvedBrowse {
  readonly kind: TitlesKind;
  readonly sort: LibrarySort;
  /** The way the sort runs: the address's, or the sort's own. */
  readonly order: SortOrder;
  readonly sortOptions: readonly LibrarySort[];
  readonly showsFolders: boolean;
  readonly view: "all" | "folders";
  readonly libraryId: number | undefined;
  readonly currentLabel: string;
}

/**
 * A library's criteria (useListCriteria): its text, its sort and, a films' or a series' library's,
 * its chips (D417 §1), kept in the address; with the page's state and its library's as the list is
 * asked for them.
 */
export function useLibraryCriteria(
  fromAddress: BrowseState,
  resolved: ResolvedBrowse,
): {
  readonly criteria: ShownCriteria;
  readonly state: BrowseState;
  readonly listedResolved: ResolvedBrowse;
} {
  const { navigation } = useServices();
  const chipsKind = chipsKindOf(resolved.kind);
  const criteria = useListCriteria(
    {
      query: fromAddress.query,
      choice: { sort: resolved.sort, order: resolved.order },
      filters: chipsKind === undefined ? {} : (fromAddress.filters ?? {}),
    },
    // The library's own genres, as its list names them (D480 §1), not another library's.
    { kind: chipsKind, scope: `${String(chipsKind)}/${String(resolved.libraryId)}` },
    (next) => {
      navigation.replace(routeFor(fromAddress, criteriaOverrides(next, resolved)));
    },
  );
  const { listed } = criteria;
  return {
    criteria,
    state: { ...fromAddress, query: listed.query.trim(), filters: listed.filters },
    listedResolved: { ...resolved, sort: listed.choice.sort, order: listed.choice.order },
  };
}

/**
 * A library's list as GET /items is asked for it: its criteria, its search one of them, and no
 * limit, the whole list in one answer (D475).
 */
function titlesQuery(
  list: {
    readonly kind: TitlesKind;
    readonly library: number | undefined;
    readonly sort: LibrarySort;
    readonly order: SortOrder;
    readonly search: string;
    readonly filters: ListFilters;
  },
  cursor: string,
) {
  const { kind, library, sort, order, search } = list;
  return {
    kind: kindsQuery(kind),
    sort,
    ...orderQuery({ sort, order }),
    ...(library === undefined ? {} : { library }),
    ...(search === "" ? {} : { query: search }),
    ...filtersQuery(list.filters),
    ...(cursor === "" ? {} : { cursor }),
  };
}

/** A library's list's pages, as GET /items reads them for its kind, library, search, chips and sort. */
export function useTitlesPages(list: {
  readonly kind: TitlesKind;
  readonly library: number | undefined;
  readonly search: string;
  readonly filters: ListFilters;
  readonly choice: SortChoice;
  readonly listKey: string;
  readonly onGenres: ((genres: readonly Genre[]) => void) | undefined;
}): Pages<Entry> {
  const { kind, library, search, filters, onGenres } = list;
  const { sort, order } = list.choice;
  const { genre, decade, isUnwatchedOnly } = filters;
  const queryOf = useCallback(
    (cursor: string): ItemsQuery => {
      const query = titlesQuery(
        {
          kind,
          library,
          sort,
          order,
          search,
          filters: chipsOf({ genre, decade, isUnwatchedOnly }),
        },
        cursor,
      );
      // The first page names the chips' genres, which read none of their own (D480 §1).
      const isNamingGenres = onGenres !== undefined && cursor === "";
      return isNamingGenres ? { ...query, genres: true } : query;
    },
    [kind, library, sort, order, search, genre, decade, isUnwatchedOnly, onGenres],
  );
  return useItemsPages({
    queryOf,
    kept: listsKept,
    listKey: list.listKey,
    onGenres,
    isCounted: true,
  });
}
