// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of continue-watching.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { OrderingPlace } from "@orpheum/sdk/episode-place";
import type { components } from "@orpheum/sdk/gen/api";
import { useTranslation } from "react-i18next";
import { placeCode } from "./episode-place.ts";

/** One row of Continue Watching or Next Up, as the server sends it. */
export type ContinueWatchingRow = components["schemas"]["InProgressBody"];

/** An episode's series, place and own name, for naming its row. */
export interface EpisodeNaming {
  readonly seriesName: string;
  readonly seasonNumber: number;
  readonly episodeNumber: number;
  readonly episodeName: string;
  /**
   * Its place in the ordering the person watches its series in, "Disc 2 · 3", when that is not
   * aired and holds it (episode-orderings.md §7 Q8); else the aired season and number name it.
   */
  readonly place?: string | undefined;
}

/** What a row is called: a film's name, or an episode's series, place and name. */
export function rowName(
  row: Pick<ContinueWatchingRow, "name" | "episode">,
  formatEpisodeName: (episode: EpisodeNaming) => string,
  formatPlace: (ordering: string, place: OrderingPlace) => string = () => "",
): string {
  if (row.episode === undefined) {
    return row.name;
  }
  const { seriesName, seasonNumber, episodeNumber, ordering, inOrdering } = row.episode;
  const place =
    ordering === undefined || inOrdering === undefined
      ? undefined
      : formatPlace(ordering, inOrdering);
  return formatEpisodeName({
    seriesName,
    seasonNumber,
    episodeNumber,
    episodeName: row.name,
    place,
  });
}

/**
 * How a row is named where it is shown, Continue Watching's card and the idle bar's last played
 * (now-playing-idle.tsx): its film's name, or its series, place in the watched ordering and name.
 */
export function useRowNamer(): (row: ContinueWatchingRow) => string {
  const { t } = useTranslation();
  return (row) =>
    rowName(
      row,
      (episode) =>
        episode.place === undefined
          ? t("continueWatching.episode", { ...episode })
          : t("continueWatching.episodeInOrdering", { ...episode }),
      (ordering, place) => placeCode(t, ordering, place),
    );
}
