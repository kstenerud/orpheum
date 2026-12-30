// SPDX-License-Identifier: MPL-2.0

/** What player-back.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./now-playing-words.ts";
import type { TFunction } from "i18next";

/** What the way back's second line is made from (P9): any of it may be unknown. */
export interface WayBackFacts {
  readonly showName?: string | undefined;
  readonly seasonNumber?: number | undefined;
  readonly episodeNumber?: number | undefined;
  readonly year?: number | undefined;
  readonly genres?: readonly string[] | undefined;
}

/**
 * The way back's second line in full screen (P9): an episode's show and place, "The show · S1 E4"; a
 * film's year and first two genres, "2019 · Drama, Mystery", either alone where the other is
 * unknown; undefined where none is, the name standing alone.
 */
export function wayBackLine(t: TFunction, facts: WayBackFacts): string | undefined {
  const { showName, seasonNumber, episodeNumber, year } = facts;
  if (showName !== undefined && seasonNumber !== undefined && episodeNumber !== undefined) {
    return t("nowPlaying.wayBackEpisode", {
      show: showName,
      season: seasonNumber,
      episode: episodeNumber,
    });
  }
  if (showName !== undefined) {
    return showName;
  }
  const genres = (facts.genres ?? []).slice(0, 2).join(", ");
  if (year !== undefined && genres !== "") {
    return t("nowPlaying.wayBackYearAndGenres", { year: String(year), genres });
  }
  if (year !== undefined) {
    return String(year);
  }
  return genres === "" ? undefined : genres;
}
