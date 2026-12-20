// SPDX-License-Identifier: MPL-2.0

/**
 * A browse list's pages of films and series (GET /items), read again as the server's state changes
 * and kept in the tab by the list's key: Films' and Series' lists (browse.tsx) and a
 * library's (library-browse.tsx). The first page, asked for them, names the chips' genres (D480 §1).
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { paths } from "@orpheum/sdk/gen/api";
import { useCallback } from "react";

import type { Genre } from "./list-filters.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import type { Remembered } from "./remembered.ts";
import { usePages, type Page, type Pages, type ReadPage } from "./use-pages.ts";

/** One film, series or other video in a list, as the server sends it. */
export type Entry =
  components["schemas"]["TitleEntryBody"] | components["schemas"]["SeriesEntryBody"];

/** GET /items' query for one page. */
export type ItemsQuery = NonNullable<paths["/items"]["get"]["parameters"]["query"]>;

/** An entry's id, by which a list shows an entry read twice once. */
const entryId = (entry: Entry): number => entry.id;

/** How a browse list is read: its pages' query, what it is kept by, and who is told its genres. */
export interface ItemsPagesAsked {
  /** The query for the page at cursor ("" for the first); a new one reads the list again. */
  readonly queryOf: (cursor: string) => ItemsQuery;
  /** Where the tab keeps the lists it read (browse.tsx's listsKept). */
  readonly kept: Remembered<ReadPage<Entry>[]>;
  /** What it lists, by which it is kept. */
  readonly listKey: string;
  /** Told the genres a page names, where it asked for them. */
  readonly onGenres: ((genres: readonly Genre[]) => void) | undefined;
  /** Whether its pages carry the list's total, as the server says it. */
  readonly isCounted: boolean;
}

/** The pages of the browse list asked describes. */
export function useItemsPages(asked: ItemsPagesAsked): Pages<Entry> {
  const { api } = useServices();
  const { queryOf, onGenres, isCounted } = asked;
  const loadPage = useCallback(
    async (cursor: string): Promise<Page<Entry>> => {
      const got = dataOrThrow(await api.GET("/items", { params: { query: queryOf(cursor) } }));
      if (onGenres !== undefined && got.genres !== undefined && got.genres !== null) {
        onGenres(got.genres);
      }
      const page = { items: got.items ?? [], nextCursor: got.nextCursor ?? "" };
      return isCounted ? { ...page, total: got.total } : page;
    },
    [api, queryOf, onGenres, isCounted],
  );
  return usePages(loadPage, useBackgroundChangesPoller(), {
    idOf: entryId,
    remembered: { in: asked.kept, key: asked.listKey },
  });
}
