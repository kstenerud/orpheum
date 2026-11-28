// SPDX-License-Identifier: MPL-2.0

/**
 * A title's or a series' page read as the person presses the link that opens it: the page drew one
 * "Loading…" until its own read of GET /items/{id} answered, though the card pressed had named the
 * item (the owner, 2026-11-28: "use the data right from the start rather than waiting on later
 * data"). The read is the page's own, under its key (readAhead), so the page joins it or shows its
 * answer and asks nothing. On the press, never on focus (D258 §2), as a film warms up
 * (warm-on-press.ts).
 */

import type { MouseEvent } from "react";

import { episodeReachedOf } from "./episode-reached.ts";
import { readSeries, readTitle, seriesKey, titleKey } from "./item-detail.ts";
import { useServices } from "./services.tsx";
import { readAhead } from "./use-resource.ts";
import { routeOnPress } from "./warm-on-press.ts";

/**
 * A click handler for an element's capture phase: a plain press of a link under it to a title's or a
 * series' page reads that page's item before the link follows. A series is read at the season its
 * page will show: the one it returns to (episodeReachedOf), else the link's.
 */
export function useReadsAheadOnPress(): (event: MouseEvent<HTMLElement>) => void {
  const { api } = useServices();
  return (event) => {
    const route = routeOnPress(event);
    if (route?.screen === "title") {
      const { itemId } = route;
      readAhead(titleKey(itemId), async () => await readTitle(api, itemId));
    } else if (route?.screen === "series-page") {
      const { collectionId } = route;
      const arrival = episodeReachedOf(collectionId);
      const season = arrival === undefined ? route.season : arrival.season;
      readAhead(seriesKey(collectionId), async () => await readSeries(api, collectionId, season));
    }
  };
}
