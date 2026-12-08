// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { noteEpisodeReached } from "./episode-reached.ts";
import { useServices } from "./services.ts";
import { seasonOfEpisode } from "./upward.ts";
import type { PlaybackDecision } from "./watching.ts";

// What the Play page's top (play-up.tsx) notes as its playback names what it plays: the title's page
// in place of the page's history entry, and the episode reached for its series' page.

/** What a playback plays, as its decision says it. */
type Plays = PlaybackDecision["plays"];

/**
 * Notes on the Play page's history entry its title's page, titleId's, as the page to show in its
 * place when the browser's Back or Forward returns to it (D383 §1), and, after a reload, the page a
 * cast's receiver with no controller goes to (§2); nothing where the playback names no title.
 */
export function useTitleNotedInPlace(titleId: number | undefined): void {
  const { navigation } = useServices();
  useEffect(() => {
    // Only on the Play page's own entry: never on a page the person has gone on to.
    if (titleId !== undefined && navigation.route().screen === "play") {
      navigation.noteInPlace({ screen: "title", itemId: titleId });
    }
  }, [navigation, titleId]);
}

/** Notes the episode a playback plays as reached, for its series' page (D367 §9). */
export function useEpisodePlayed(plays: Plays): void {
  const place = plays?.episode;
  const episodeId = plays?.itemId;
  const seriesId = place?.seriesId;
  const season = place === undefined ? undefined : seasonOfEpisode(place);
  useEffect(() => {
    if (seriesId !== undefined && episodeId !== undefined) {
      noteEpisodeReached(seriesId, { season, episodeId });
    }
  }, [seriesId, season, episodeId]);
}
