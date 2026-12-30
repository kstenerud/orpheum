// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of subtitles.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { subtitleTrackKey } from "@orpheum/sdk/subtitle-track";
import { useTranslation } from "react-i18next";
import type { ActionChoice } from "./route-chooser-model.ts";
import { useTrackLabel, type SubtitleChoice } from "./subtitle-choice.ts";

/**
 * The choices of the subtitles: Off first, then each track by its name, the chosen one current. Under
 * the film (TrackMenu) and over it, 💬 (player-menus.tsx), alike.
 */
export function useSubtitleChoices(choice: SubtitleChoice): readonly ActionChoice[] {
  const { t } = useTranslation();
  const labelOf = useTrackLabel();
  const { tracks, chosenTrackKey, choose } = choice;
  const off: ActionChoice = {
    key: "off",
    label: t("play.subtitles.off"),
    isCurrent: chosenTrackKey === undefined,
    onChoose: () => {
      choose(undefined);
    },
  };
  const trackChoices = tracks.map((track): ActionChoice => {
    const key = subtitleTrackKey(track);
    const label = labelOf(track);
    return {
      key: key ?? label,
      label,
      isCurrent: key !== undefined && key === chosenTrackKey,
      onChoose: () => {
        choose(key);
      },
    };
  });
  return [off, ...trackChoices];
}

/**
 * The styles a chosen text track can be drawn in (D616 §1), Automatic first, the current one marked:
 * under the film (StyleMenu) and in 💬 (player-menus.tsx) alike, and none while subtitles are off.
 */
export function useSubtitleStyleChoices(choice: SubtitleChoice): readonly ActionChoice[] {
  const { t } = useTranslation();
  const { chosenTrackKey, style, chooseStyle } = choice;
  if (chosenTrackKey === undefined) {
    return [];
  }
  const labels = {
    automatic: t("play.subtitles.styleAutomatic"),
    simple: t("play.subtitles.styleSimple"),
    full: t("play.subtitles.styleFull"),
  } as const;
  return (["automatic", "simple", "full"] as const).map((each) => ({
    key: each,
    label: labels[each],
    isCurrent: each === style,
    onChoose: () => {
      chooseStyle(each);
    },
  }));
}
