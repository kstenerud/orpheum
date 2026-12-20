// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import {
  groupName as sdkGroupName,
  placeCode as sdkPlaceCode,
  type OrderingPlace,
  type PlaceWords,
} from "@orpheum/sdk/episode-place";

/** The catalogue's words for an episode's place, in t's language. */
function placeWordsOf(t: TFunction): PlaceWords {
  return {
    episodeCode: (season, number) => t("title.episodeCode", { season, number }),
    episode: (number) => t("ordering.episode", { number }),
    groupPlace: (group, number) => t("ordering.groupPlace", { group, number }),
    part: (number) => t("ordering.part", { number }),
    specials: t("title.specials"),
    season: (season) => t("title.season", { season }),
  };
}

/**
 * How a place is labelled, in the ordering the person watches its series in, by the catalogue's
 * words: the SDK's placeCode, which a Chromecast's Up next says it by too.
 */
export function placeCode(
  t: TFunction,
  ordering: string | undefined,
  place: OrderingPlace,
): string {
  return sdkPlaceCode(placeWordsOf(t), ordering, place);
}

/** The name of a group, as its heading says it, by the catalogue's words (the SDK's groupName). */
export function groupName(
  t: TFunction,
  ordering: string | undefined,
  group: { readonly number: number; readonly name?: string | undefined },
): string {
  return sdkGroupName(placeWordsOf(t), ordering, group);
}
