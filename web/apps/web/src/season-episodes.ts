// SPDX-License-Identifier: MPL-2.0

/**
 * A series' episodes read a page at a time (D306 §9), each list read again in the background while
 * shown: one season's (GET /items/{id}/groups/{group}), and those the ordering the person watches
 * the series in leaves out (GET /items/{id}/not-in-order, episode-orderings.md §7 Q4).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback } from "react";

import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { usePages, type Page, type Pages } from "./use-pages.ts";

/** An episode as a series' page lists it. */
export type Episode = components["schemas"]["EpisodeBody"];

/** How many of a season's episodes one read asks for: a season or two of most series. */
const episodesPerPage = 100; // the server's shownSeasonPageSize, the page its answer carries

/** An episode's id, by which a season shows an episode read twice once. */
const episodeId = (episode: Episode): number => episode.id;

/** The query asking for the page after cursor, the first when cursor is empty. */
function pageQuery(cursor: string): { limit: number; cursor?: string } {
  return { limit: episodesPerPage, ...(cursor === "" ? {} : { cursor }) };
}

/**
 * One season's episodes, its first page the one given where the series' read carried it (D477 §1).
 */
export function useSeasonEpisodes(
  seriesId: number,
  season: number,
  given: Page<Episode> | undefined,
): Pages<Episode> {
  const { api } = useServices();
  const loadPage = useCallback(
    async (cursor: string): Promise<Page<Episode>> => {
      const seasonPage = dataOrThrow(
        await api.GET("/items/{id}/groups/{group}", {
          params: { path: { id: seriesId, group: season }, query: pageQuery(cursor) },
        }),
      );
      return { items: seasonPage.episodes ?? [], nextCursor: seasonPage.nextCursor ?? "" };
    },
    [api, seriesId, season],
  );
  return usePages(loadPage, useBackgroundChangesPoller(), { idOf: episodeId, given });
}

/** The episodes the ordering the person watches the series seriesId in leaves out. */
export function useEpisodesNotInOrder(seriesId: number): Pages<Episode> {
  const { api } = useServices();
  const loadPage = useCallback(
    async (cursor: string): Promise<Page<Episode>> => {
      const notInPage = dataOrThrow(
        await api.GET("/items/{id}/not-in-order", {
          params: { path: { id: seriesId }, query: pageQuery(cursor) },
        }),
      );
      return { items: notInPage.episodes ?? [], nextCursor: notInPage.nextCursor ?? "" };
    },
    [api, seriesId],
  );
  return usePages(loadPage, useBackgroundChangesPoller(), { idOf: episodeId });
}
