// SPDX-License-Identifier: MPL-2.0

/**
 * The one Play (D740 §1, D755 §3): a link, whose words say what it does now. Where it plays is
 * chosen in the session sheet the bar's pill opens (R31), not here. Drawn as its triangle alone, on a
 * title's page and a series' (PlayIconLink; the owner, 2026-12-20: "Replace the worded play button").
 */

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { resumeTheBarsFilm } from "./bar-plays.ts";
import { Link } from "./link.tsx";
import { isFilmOn, usePlayGoes, type PlayGoes } from "./play-goes.ts";
import { PlayIcon } from "./player-icons.tsx";
import { resumes, type PlayStart, type Route } from "./router.ts";

/**
 * The film a page's Play plays: its file, the title it plays as (B0 question 20), and where it
 * starts while nothing else is on: where its person stopped unless start says otherwise (Next up's
 * episode, from the beginning: D743 §4).
 */
interface PlayedFilm {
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
function usePlayAction(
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

/**
 * The one Play drawn as its triangle alone, between an episode's ⏮ and ⏭ as the bar's is (the owner,
 * 2026-12-20: the words "clutter things up"): a link that plays (actionOf), its words its name for a
 * screen reader and a pointer's hover. The film the bar shows paused plays as it opens (resumeTheBarsFilm).
 */
export function PlayIconLink(props: {
  readonly film: PlayedFilm;
  /** Its name while this film is not on and no screen is picked: "Play", "Play S1 E1". */
  readonly words: string;
}): JSX.Element {
  const action = usePlayAction(props.film, props.words);
  return (
    <Link
      to={action.to}
      className="icon-button title__play-link"
      label={action.name}
      onFollow={() => {
        resumeTheBarsFilm(props.film.fileId);
      }}
    >
      <PlayIcon />
    </Link>
  );
}

/**
 * The one Play with its words after its triangle: a title's first press where its person stopped
 * partway, "▶ Resume from 33:45" (D774 §6), a link that plays (actionOf) as PlayIconLink does.
 */
export function PlayWordedLink(props: {
  readonly film: PlayedFilm;
  /** Its words while this film is not on and no screen is picked: "Resume from 33:45". */
  readonly words: string;
}): JSX.Element {
  const action = usePlayAction(props.film, props.words);
  return (
    <Link
      to={action.to}
      className="title__play"
      onFollow={() => {
        resumeTheBarsFilm(props.film.fileId);
      }}
    >
      <PlayIcon className="title__play-icon" />
      {action.name}
    </Link>
  );
}
