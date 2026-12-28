// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";
import { use, useMemo, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useTitleOpenedFrom } from "./around-file.ts";
import { useBackTarget } from "./input-told.ts";
import {
  PlayItemContext,
  PlayLeavingContext,
  PlayUpwardContext,
  PlayWayBackFilmContext,
} from "./play-upward.ts";
import type { WayBackFilm } from "./play-upward.ts";
import { BackArrow, wayBackLine } from "./player-back.tsx";
import { useTitleReadIfAny } from "./title-read.ts";
import { titlePageOf } from "./play-way-back.ts";
import { routeHref, routeOfHref, type Route } from "./router.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useLibraryContext } from "./up-trail.tsx";
import { useHasControlsOverThePicture } from "./upright.ts";
import {
  episodeCrumbs,
  episodeHere,
  libraryCrumb,
  parentOf,
  titleCrumb,
  type Crumb,
  type LibraryContext,
  type Upward,
} from "./upward.ts";
import type { PlaybackDecision } from "./watching.ts";
import { useEpisodePlayed, useTitleNotedInPlace } from "./play-noted.ts";

/** What a playback plays, as its decision says it. */
type Plays = PlaybackDecision["plays"];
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
 * The Play page's top. Off a television no ← and no name are drawn above or over the film (P4): the
 * way back is the bar's, given its film (play-way-back.ts, D787 §4), and the film's name stays as
 * the page's h1 for a screen reader alone. A television, whose remote's Back with nothing of the
 * app behind goes up as the Up does, keeps its name above the picture. While the playback opens,
 * no film drawn and no way back handed the bar yet, the page keeps its ← with the name inside it
 * (isOpening). Notes an episode played,
 * whose series' page shows its season when returned to (D367 §9).
 */
function PlayBack(props: {
  readonly upward: Upward;
  readonly plays: Plays;
  readonly heading: string | undefined;
  readonly isOpening: boolean;
}): JSX.Element | null {
  useEpisodePlayed(props.plays);
  const parent = parentOf(props.upward);
  const isTelevision = isOnTelevision();
  if (props.isOpening && !isTelevision) {
    return <BackArrow parent={parent} heading={props.heading} />;
  }
  const seen = isTelevision ? "play__title" : "play__title play__title--unseen";
  return (
    <>
      {isTelevision ? <UpByTheRemote up={parent?.to ?? { screen: "home" }} /> : null}
      {props.heading === undefined ? null : <h1 className={seen}>{props.heading}</h1>}
    </>
  );
}

/**
 * The Play page's top, over children, the player, whose overlay finds its Up by PlayUpwardContext:
 * its ← and the film's name where the controls lie under the film; neither where the overlay
 * draws them over the picture, so the page has one ← (R41); a cast's receiver shows neither
 * (D337 §3). Notes on the page's history entry its title's page, which Back or Forward shows in its place.
 * isOpening: the playback opens, no overlay drawn yet, so the top holds the ← in every layout.
 */
export function PlayTop(props: {
  readonly plays: Plays;
  readonly titleName: string | undefined;
  readonly isOwn: boolean;
  readonly isOpening?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { plays, titleName, isOwn } = props;
  const upward = usePlayUpward(plays, titleName);
  useTitleNotedInPlace(plays?.itemId);
  const isOpening = props.isOpening === true;
  const isOverlaid = useHasControlsOverThePicture() && !isOpening;
  // A television's name gives way to its overlay; elsewhere it is for a screen reader alone (P4).
  const heading = isOverlaid && isOnTelevision() ? undefined : titleName;
  const top = isOwn ? (
    <PlayBack upward={upward} plays={plays} heading={heading} isOpening={isOpening} />
  ) : null;
  return (
    <>
      {isATopRow(top !== null && heading !== undefined, isOpening) ? (
        <div className="play__top">{top}</div>
      ) : (
        top
      )}
      {isOwn ? (
        <PlayContexts upward={upward} itemId={plays?.itemId}>
          {props.children}
        </PlayContexts>
      ) : (
        props.children
      )}
    </>
  );
}

/** The player's way up and the title it plays, for its overlay (PlayUpwardContext, PlayItemContext). */
function PlayContexts(props: {
  readonly upward: Upward;
  readonly itemId: number | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <PlayUpwardContext value={props.upward}>
      <PlayItemContext value={props.itemId}>{props.children}</PlayItemContext>
    </PlayUpwardContext>
  );
}

/** Whether a named top is drawn as a row above the picture: a television's, or the ← while opening. */
function isATopRow(isNamed: boolean, isOpening: boolean): boolean {
  return isNamed && (isOnTelevision() || isOpening);
}

/**
 * The Play page's top while its playback opens, over children: the title the page was opened from,
 * as the tab holds its read from the title's page (titleKey), names the film and its way up from the
 * first frame, where the page drew a lone "Loading…" until the playback said them (the owner,
 * 2026-11-28); read once, as the page opens (useTitleOpenedFrom). Children alone where the tab holds no such title, or the page plays no film of its
 * own (a cast's receiver, isOwn false).
 */
export function OpeningTop(props: {
  readonly isOwn: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const title = useTitleOpenedFrom();
  const plays = useMemo(() => (title === undefined ? undefined : playsOf(title)), [title]);
  return title === undefined || !props.isOwn ? (
    props.children
  ) : (
    <PlayTop plays={plays} titleName={title.name} isOwn isOpening>
      {props.children}
    </PlayTop>
  );
}

/** Tells a remote's Back where up is, with no control to show: a television's player. */
function UpByTheRemote(props: { readonly up: Route }): null {
  useBackTarget(props.up);
  return null;
}

/**
 * The overlay's way out and what plays (R51; D367 §6, §8; D407 §1): the player's one ← (BackArrow),
 * up to the page above what plays; a remote's Back hides the overlay first (D407 §5, Q5), and while
 * Up next shows, a press on it puts that away instead (the owner, 2026-11-23). Given isFilmNamed,
 * full screen's (P9): ‹, the title's poster and its two lines, its name and wayBackLine's, once the
 * title is read (or as the page's session names it, PlayWayBackFilmContext); the bare ← until then,
 * and on a television's top row. A guest's asks before they leave (PlayLeavingContext), with no page
 * above it, onQuestionOpenChange told as it asks. Nothing on a cast's receiver.
 */
export function OverlayBack(props: {
  readonly isFilmNamed?: boolean;
  /** Told as a guest's question to leave opens and closes (BackArrow's onQuestionOpenChange). */
  readonly onQuestionOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element | null {
  const upward = use(PlayUpwardContext);
  const itemId = use(PlayItemContext);
  const film = useOverlaysWayBackFilm(props.isFilmNamed === true, itemId);
  const leaving = use(PlayLeavingContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  if (leaving !== undefined && upward !== undefined) {
    return (
      <BackArrow
        parent={parent}
        isOverTheFilm
        film={film}
        leaving={leaving}
        onQuestionOpenChange={props.onQuestionOpenChange}
      />
    );
  }
  if (parent === undefined) {
    return null;
  }
  // Its film named, in two as the bar's (D789, D793): ‹ goes back, the poster and lines open the
  // title's page.
  const info = film === undefined ? undefined : titlePageOf(itemId);
  return <BackArrow parent={parent} isOverTheFilm film={film} info={info} />;
}

/**
 * The film full screen's way back names where isFilmNamed: the page's session's (PlayWayBackFilmContext),
 * else that of the title itemId, read; undefined where not named.
 */
function useOverlaysWayBackFilm(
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
