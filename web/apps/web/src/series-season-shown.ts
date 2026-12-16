// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type RefObject } from "react";

import { episodeReachedOf, letGoOfEpisodeReached, type EpisodeReached } from "./episode-reached.ts";
import { restoreWhenDrawn } from "./focus-memory.ts";
import { focusAndShow } from "./focus-navigation.ts";
import { showPosterInRow } from "./poster-row-ends.ts";
import type { Navigation } from "./navigation.ts";
import { routeHref } from "./router.ts";

// The season a series' page (series.tsx) shows: the one returned to from an episode, and kept in
// view in its row of seasons.

/**
 * The season shown in view, where the row scrolls sideways past it, and clear of the row's fade as
 * any poster the row scrolls to is (showPosterInRow).
 */
export function useSeasonKeptInRow(
  rowRef: RefObject<HTMLUListElement | null>,
  seasonNumber: number,
): void {
  useEffect(() => {
    const row = rowRef.current;
    const current = row?.querySelector('[aria-current="page"]');
    if (row !== null && current instanceof HTMLElement) {
      showPosterInRow(row, current);
    }
  }, [rowRef, seasonNumber]);
}

/**
 * Returning to a series from one of its episodes (D367 §9): the season of the episode last reached,
 * its page or its playing, in place of the season the entry held, and that episode focused once
 * drawn; the season the address names otherwise. Returns the season to show.
 */
export function useSeasonReturnedTo(
  seriesId: number,
  season: number | undefined,
  navigation: Navigation,
): number | undefined {
  const [arrival] = useState<EpisodeReached | undefined>(() => episodeReachedOf(seriesId));
  // The arrival's season, shown until the address holds it; then the address's, the row's.
  const [arriving, setArriving] = useState(arrival);
  if (arriving !== undefined && arriving.season === season) {
    setArriving(undefined);
  }
  useEffect(() => {
    if (arrival === undefined) {
      return undefined;
    }
    letGoOfEpisodeReached(seriesId, arrival);
    const at = arrival.season;
    navigation.replace(
      at === undefined
        ? { screen: "series-page", collectionId: seriesId }
        : { screen: "series-page", collectionId: seriesId, season: at },
    );
    const episode = routeHref({ screen: "title", itemId: arrival.episodeId });
    return restoreWhenDrawn({ href: episode, ordinal: 0 }, document.body, (element) => {
      focusAndShow(element, false);
    });
  }, [arrival, seriesId, navigation]);
  return arriving === undefined ? season : arriving.season;
}
