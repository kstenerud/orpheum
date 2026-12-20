// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";
import { useEffect } from "react";

import { noteEpisodeReached } from "./episode-reached.ts";
import { seasonOfEpisode } from "./upward.ts";

// An episode's page (title.tsx) noted reached for its series' page (episode-reached.ts); apart from
// episode-reached.ts, which the first page loads, as the season is read with the library's words.

/** Notes an episode's page shown, which its series' page shows when returned to (D367 §9). */
export function useEpisodeReached(
  title: Pick<components["schemas"]["ItemBody"], "id" | "episode"> | undefined,
): void {
  const place = title?.episode;
  const id = title?.id;
  const seriesId = place?.seriesId;
  const season = place === undefined ? undefined : seasonOfEpisode(place);
  useEffect(() => {
    if (seriesId !== undefined && id !== undefined) {
      noteEpisodeReached(seriesId, { season, episodeId: id });
    }
  }, [seriesId, season, id]);
}
