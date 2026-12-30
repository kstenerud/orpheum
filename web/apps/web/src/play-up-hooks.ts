// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of play-up.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { components } from "@orpheum/sdk/gen/api";
import { use, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PlayWayBackFilmContext } from "./play-upward.ts";
import type { WayBackFilm } from "./play-upward.ts";
import { wayBackLine } from "./player-back-model.ts";
import { useTitleReadIfAny } from "./title-read.ts";
import { routeHref, routeOfHref, type Route } from "./router.ts";
import { useLibraryContext } from "./up-trail-hooks.ts";
import {
  episodeCrumbs,
  episodeHere,
  libraryCrumb,
  titleCrumb,
  type Crumb,
  type LibraryContext,
  type Upward,
} from "./upward.ts";
import type { PlaybackDecision } from "./watching.ts";

/** What a playback plays, as its decision says it. */
export type Plays = PlaybackDecision["plays"];

type PlaysBody = components["schemas"]["PlaysBody"];

type TitleBody = components["schemas"]["ItemBody"];

/** Home, the page above a Play page whose playback says nothing of what it plays. */
function homeCrumb(context: LibraryContext): Crumb {
  return {
    label: context.t("trail.home"),
    to: { screen: "home" },
    isIt: (route) => route.screen === "home",
  };
}

/**
 * Where a Play page sits (D367 §2): under the info page of what plays, as one goes through it to play
 * (the owner, 2026-10-28: "it always leaves a trail that goes back to the info page before going any
 * further back"): an episode's under its own page, at its season of its series, under the library; a
 * film's under the film's page, and an extra's under its own page, under its film's; an other
 * video's under its own page, under its library's list; home where the server does not say what it
 * plays, or names no library of the person's over an other video's file (D363 §6).
 */
export function playUpward(
  plays: Plays,
  titleName: string | undefined,
  context: LibraryContext,
): Upward {
  const name = titleName ?? "";
  if (plays === undefined) {
    return { crumbs: [homeCrumb(context)], here: name };
  }
  const libraries =
    plays.libraryId === undefined
      ? undefined
      : [{ id: plays.libraryId, name: plays.libraryName ?? context.t("browse.library") }];
  const here = context.t("trail.playing");
  if (plays.episode !== undefined) {
    const episode = titleCrumb(plays.itemId, episodeHere(context.t, plays.episode, name));
    return { crumbs: [...episodeCrumbs(plays.episode, libraries, context), episode], here };
  }
  const page = titleCrumb(plays.itemId, name);
  if (plays.kind === "other") {
    const list = libraries === undefined ? homeCrumb(context) : libraryCrumb(libraries, context);
    return { crumbs: [list, page], here };
  }
  const library = libraryCrumb(libraries, context);
  const film = plays.filmOfExtra;
  if (film !== undefined) {
    return { crumbs: [library, titleCrumb(film.id, film.name), page], here };
  }
  return { crumbs: [library, page], here };
}

/**
 * What title plays as, as a Play page's playback says what it plays (PlaysBody), so a page that holds
 * the title has the player's way up over its film (usePlayUpward) before a playback says it: a cast's
 * remote ("The caster device shows the back links just like the local video player does", the owner,
 * 2026-11-23), and the Play page while its playback opens. Its library is the title's first.
 */
export function playsOf(title: TitleBody): PlaysBody {
  const library = title.libraries?.[0];
  return {
    itemId: title.id,
    kind: title.kind,
    ...(title.episode === undefined ? {} : { episode: title.episode }),
    ...(title.filmOfExtra === undefined ? {} : { filmOfExtra: title.filmOfExtra }),
    ...(library === undefined ? {} : { libraryId: library.id, libraryName: library.name }),
  };
}

/** The Play page's place, the same object while what it plays and the history behind it are. */
export function usePlayUpward(plays: Plays, titleName: string | undefined): Upward {
  const { t, behind } = useLibraryContext();
  // The history's routes are read anew at each render: their addresses say when they changed.
  const behindHrefs = behind.map(routeHref).join(" ");
  return useMemo(
    () => playUpward(plays, titleName, { t, behind: routesOf(behindHrefs) }),
    [plays, titleName, t, behindHrefs],
  );
}

/** The routes of addresses of this app's, each a whole address, apart by spaces. */
function routesOf(hrefs: string): Route[] {
  return hrefs === "" ? [] : hrefs.split(" ").map(routeOfHref);
}

/**
 * The film full screen's way back names where isFilmNamed: the page's session's (PlayWayBackFilmContext),
 * else that of the title itemId, read; undefined where not named.
 */
export function useOverlaysWayBackFilm(
  isFilmNamed: boolean,
  itemId: number | undefined,
): WayBackFilm | undefined {
  const given = use(PlayWayBackFilmContext);
  const read = useWayBackFilm(isFilmNamed && given === undefined ? itemId : undefined);
  return isFilmNamed ? (given ?? read) : undefined;
}

/** The way back's film of the title itemId (P9), undefined while unread or where none is named. */
function useWayBackFilm(itemId: number | undefined): WayBackFilm | undefined {
  const { t } = useTranslation();
  const read = useTitleReadIfAny(itemId);
  const title = read.state === "loaded" ? read.value : undefined;
  if (title === undefined) {
    return undefined;
  }
  const line = wayBackLine(t, {
    showName: title.episode?.seriesName,
    seasonNumber: title.episode?.seasonNumber,
    episodeNumber: title.episode?.episodeNumber,
    year: title.year,
    genres: (title.genres ?? []).map((genre) => genre.name),
  });
  return {
    posterSha256: title.art.posterSha256,
    stillSha256: title.art.noPosterStillSha256,
    title: title.name,
    line,
  };
}
