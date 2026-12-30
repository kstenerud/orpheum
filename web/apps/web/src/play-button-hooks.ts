// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of play-button.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { useTranslation } from "react-i18next";
import { isFilmOn, usePlayGoes, type PlayGoes } from "./play-goes.ts";
import { resumes, type PlayStart, type Route } from "./router.ts";

/**
 * The film a page's Play plays: its file, the title it plays as (B0 question 20), and where it
 * starts while nothing else is on: where its person stopped unless start says otherwise (Next up's
 * episode, from the beginning: D743 §4).
 */
export interface PlayedFilm {
  readonly fileId: number;
  readonly itemId?: number | undefined;
  readonly start?: PlayStart | undefined;
}

/**
 * What Play does, by what is on (D755 §3): with this film cast, Open remote, to its play page, whose
 * video's area is its remote; with this film the session's this tab is in, Open player, to its play
 * page at the session's place; with a screen picked and another film or none on it, Play on
 * ‹screen› (R31), whose play page sends this film there with no question (PlayOrSendOn); else the
 * page's own words (said undefined), which start where the film's start says (PlayedFilm). No word
 * changes with Watch Together alone (R30).
 */
function actionOf(
  goes: PlayGoes,
  film: PlayedFilm,
): {
  readonly said?: "playButton.openRemote" | "playButton.openPlayer" | "playButton.playOn";
  readonly to: Route;
} {
  if (goes.castTo !== undefined && goes.castFileId === film.fileId) {
    return { said: "playButton.openRemote", to: { ...playRoute(film), start: resumes } };
  }
  if (isFilmOn(goes, film.fileId)) {
    return { said: "playButton.openPlayer", to: { ...playRoute(film), start: resumes } };
  }
  if (goes.castTo !== undefined) {
    return { said: "playButton.playOn", to: { ...playRoute(film), start: film.start ?? resumes } };
  }
  return { to: { ...playRoute(film), start: film.start ?? resumes } };
}

/** The Play page of film, from where its person stopped. */
function playRoute(film: PlayedFilm): Extract<Route, { screen: "play" }> {
  return film.itemId === undefined
    ? { screen: "play", fileId: film.fileId, start: resumes }
    : { screen: "play", fileId: film.fileId, itemId: film.itemId, start: resumes };
}

/** What a page's Play is named and where it goes, by what is on (actionOf). */
export function usePlayAction(
  film: PlayedFilm,
  words: string,
): { readonly name: string; readonly to: Route } {
  const { t } = useTranslation();
  const goes = usePlayGoes();
  const action = actionOf(goes, film);
  return {
    name: action.said === undefined ? words : t(action.said, { screen: goes.castTo }),
    to: action.to,
  };
}
