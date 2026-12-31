// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of subtitles.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { useTranslation } from "react-i18next";
import type { TargetSubtitles } from "./playback-target.ts";
import type { ActionChoice } from "./route-chooser-model.ts";

/**
 * The rows of a target's subtitles (D903 §2): Off first, then each track by its name, the one showing
 * current, each choosing as a menu's press. A track with no key is not among them, as a remote's list
 * leaves it out (hereTracksOf). Under the film (TrackMenu) and over it, 💬, here and on a castee
 * alike; none before the target says them.
 */
export function useSubtitleRows(subtitles: TargetSubtitles | undefined): readonly ActionChoice[] {
  const { t } = useTranslation();
  if (subtitles === undefined) {
    return [];
  }
  const { tracks, currentKey, choose } = subtitles;
  const off: ActionChoice = {
    key: "off",
    label: t("play.subtitles.off"),
    isCurrent: currentKey === undefined,
    onChoose: () => {
      choose(undefined, "menu");
    },
  };
  const trackRows = tracks.map((track): ActionChoice => ({
    key: track.key,
    label: track.label,
    isCurrent: track.key === currentKey,
    onChoose: () => {
      choose(track.key, "menu");
    },
  }));
  return [off, ...trackRows];
}

/**
 * The styles a chosen text track can be drawn in (D616 §1), Automatic first, the current one marked:
 * under the film (StyleMenu) and in 💬 alike, and none while subtitles are off nor where the target
 * draws no style of its own, as a castee draws none.
 */
export function useSubtitleStyleChoices(
  subtitles: TargetSubtitles | undefined,
): readonly ActionChoice[] {
  const { t } = useTranslation();
  const style = subtitles?.style;
  if (subtitles?.currentKey === undefined || style === undefined) {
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
    isCurrent: each === style.current,
    onChoose: () => {
      style.choose(each);
    },
  }));
}
