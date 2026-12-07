// SPDX-License-Identifier: MPL-2.0

/** The ordering every series has, which a person watches it in until they choose another (D159). */
export const orderingAired = "aired";

/** An episode's place in an ordering: its group, its number in it, and the group's name if any. */
export interface OrderingPlace {
  readonly groupNumber: number;
  readonly numberInGroup: number;
  /** The ordering's name for the group ("Disc 2"), where it names one. */
  readonly groupName?: string | undefined;
  /** Whether the ordering is one run, whose one group is no heading (an absolute order). */
  readonly isOnlyGroup?: boolean | undefined;
}

/**
 * The words a place is said in, in the language of whoever reads it: the web app's catalogue's
 * (its episode-place.ts), or, on a device with no catalogue, englishPlaceWords.
 */
export interface PlaceWords {
  /** In aired, the season and the number in it, as one short code. */
  readonly episodeCode: (season: number, number: number) => string;
  /** In an ordering of one run, "Episode 812". */
  readonly episode: (number: number) => string;
  /** A group's name and the number in it, "Disc 2 · 3". */
  readonly groupPlace: (group: string, number: number) => string;
  /** A group the ordering gives no name, "Part 2". */
  readonly part: (number: number) => string;
  /** Aired's season 0. */
  readonly specials: string;
  /** Aired's season n, "Season 2". */
  readonly season: (season: number) => string;
}

/**
 * The English a place is said in where there is no catalogue (a Chromecast's Up next): the web app's
 * English catalogue's words (title.*, ordering.*), which its tests check against these, so the two
 * say a place alike (playback-assembled-once.md §5 Q2). A full catalogue on such a device waits until
 * it speaks another language.
 */
export const englishPlaceWords: PlaceWords = {
  episodeCode: (season, number) => `S${String(season)}E${String(number)}`,
  episode: (number) => `Episode ${String(number)}`,
  groupPlace: (group, number) => `${group} · ${String(number)}`,
  part: (number) => `Part ${String(number)}`,
  specials: "Specials",
  season: (season) => `Season ${String(season)}`,
};

/**
 * How a place is labelled, in the ordering the person watches its series in (episode-orderings.md
 * §7 Q8): in aired, or where no ordering is named, its season and episode code; in another its group's name and the
 * number in it, "Disc 2 · 3", or "Episode 812" in an ordering of one run, or "Part 2 · 3" where the
 * ordering names no group.
 */
export function placeCode(
  words: PlaceWords,
  ordering: string | undefined,
  place: OrderingPlace,
): string {
  if (ordering === undefined || ordering === orderingAired) {
    return words.episodeCode(place.groupNumber, place.numberInGroup);
  }
  if (place.isOnlyGroup === true) {
    return words.episode(place.numberInGroup);
  }
  const group = groupName(words, ordering, { number: place.groupNumber, name: place.groupName });
  return words.groupPlace(group, place.numberInGroup);
}

/**
 * The name of a group, as its heading says it: in aired "Season 2", or "Specials" for season 0; in
 * another ordering its own name for it ("Disc 2"), else "Part 2".
 */
export function groupName(
  words: PlaceWords,
  ordering: string | undefined,
  group: { readonly number: number; readonly name?: string | undefined },
): string {
  if (ordering === undefined || ordering === orderingAired) {
    return group.number === 0 ? words.specials : words.season(group.number);
  }
  return group.name ?? words.part(group.number);
}
