// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of cast-remote-choices.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import "./cast-words.ts";
import type { PlaybackSound } from "@orpheum/sdk/playback-sound";
import type { CarriesSoundChoices } from "@orpheum/sdk/together-connection-abilities";
import { useTranslation } from "react-i18next";
import { audioTrackLabel } from "./audio-tracks.ts";
import type { ActionChoice } from "./route-chooser-model.ts";

/** The receiver's sound tracks as 💬's Sound track lists them, none until it says them. */
export function useReceiverAudioChoices(
  sound: PlaybackSound | undefined,
  connection: CarriesSoundChoices,
): readonly ActionChoice[] {
  const { t, i18n } = useTranslation();
  const words = {
    unknownLanguage: t("play.audio.unknownLanguage"),
    commentary: t("play.audio.commentary"),
    described: t("play.audio.described"),
  };
  return (sound?.audioTracks ?? []).map((track) => ({
    key: String(track.streamId),
    label: audioTrackLabel(track, i18n.language, words),
    isCurrent: track.streamId === sound?.audioStreamId,
    onChoose: () => {
      connection.chooseSound({ kind: "audioTrack", streamId: track.streamId });
    },
  }));
}
