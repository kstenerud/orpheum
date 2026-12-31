// SPDX-License-Identifier: MPL-2.0

/**
 * A subtitle track's name in the viewer's language, the one labeller of the page's tracks and a
 * castee's (D905 §2). It imports no player, so a cast's remote names a castee's tracks without
 * loading one (home-imports.test.ts).
 */

import "./play-words.ts";

import type { TFunction } from "i18next";
import { subtitleTrackLabel, type LabelledSubtitle } from "@orpheum/sdk/subtitle-track";
import { useTranslation } from "react-i18next";

/** A track's name in the menu, in the viewer's language. */
export function useTrackLabel(): (track: LabelledSubtitle) => string {
  const { t, i18n } = useTranslation();
  return labellerOf(t, i18n.language);
}

/** Names a track as the menu does, in language, by t's words. */
function labellerOf(t: TFunction, language: string): (track: LabelledSubtitle) => string {
  const words = {
    unknownLanguage: t("play.subtitles.unknownLanguage"),
    forced: t("play.subtitles.forced"),
    hearingImpaired: t("play.subtitles.hearingImpaired"),
    fetched: t("play.subtitles.fetched"),
  };
  return (track) => subtitleTrackLabel(track, language, words);
}
