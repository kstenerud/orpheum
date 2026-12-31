// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of cast-remote-testers.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import "./cast-words.ts";
import { useTranslation } from "react-i18next";
import { audioTrackLabel } from "./audio-tracks.ts";
import type { TargetTracks } from "./playback-target.ts";

/** The sound track the television plays, named as 💬 names it; undefined where it does not say. */
export function useSoundTrackPlayed(tracks: TargetTracks): string | undefined {
  const { t, i18n } = useTranslation();
  const { audio } = tracks;
  const track = audio?.tracks.find((each) => each.streamId === audio.currentStreamId);
  if (track === undefined) {
    return undefined;
  }
  return audioTrackLabel(track, i18n.language, {
    unknownLanguage: t("play.audio.unknownLanguage"),
    commentary: t("play.audio.commentary"),
    described: t("play.audio.described"),
  });
}
