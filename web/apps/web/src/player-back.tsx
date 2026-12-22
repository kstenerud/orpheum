// SPDX-License-Identifier: MPL-2.0

/*
 * The player's one way out (R41, D753 §2): one ←, in place of the trail and the name held upright as
 * the way up. It leaves the player for the page above, as the browser's own Back does (D367). A film
 * playing alone on this device stops with its place kept for Resume, no browser putting it in
 * picture-in-picture until that is redesigned (D773 §1). With company a session's film goes on. In
 * full screen the same ←, over the film (R51): Esc and the exit icon leave full screen, ← the player.
 * Given the film, it is the way back of the bar and of full screen's bottom (P1–P3, P9; D787): ‹,
 * the poster and two lines, one press; a guest's asks to leave instead (P17, P18). In the bar, given the
 * title's page, two: ‹ goes back, the poster and lines open the title's page (D789), and so in
 * full screen's (D793).
 */

import "./now-playing-words.ts";
import "./player-back.css";

import type { TFunction } from "i18next";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { overlayUpClass } from "./overlay-up.ts";
import { useBackPress } from "./player-back-press.ts";
import { BackIcon, CloseIcon } from "./player-icons.tsx";
import { Link } from "./link.tsx";
import { Poster } from "./poster.tsx";
import { routeHref, type Route } from "./router.ts";
import { useLeaveQuestion, type GuestLeaving } from "./together-leave.tsx";
import type { Crumb } from "./upward.ts";

/** The film the way back names (P1, P9): its poster and its two lines. */
export interface WayBackFilm {
  readonly posterSha256: string | undefined;
  /** The first line: the film's or the episode's name, as the bar names it. */
  readonly title: string;
  /**
   * The second line: in the bar its times (TimesLine); in full screen wayBackLine's. None: the title
   * alone, centred on the poster's height (P9).
   */
  readonly line?: ReactNode;
}

/** BackArrow's props, each said there. */
export interface BackArrowProps {
  readonly parent: Crumb | undefined;
  readonly isOverTheFilm?: boolean | undefined;
  readonly heading?: string | undefined;
  readonly film?: WayBackFilm | undefined;
  /** The title's page, which the film's poster and lines open apart from ‹ (D789). */
  readonly info?: Route | undefined;
  readonly leaving?: GuestLeaving | undefined;
  /**
   * Told as a guest's question to leave opens and closes, by which the overlay that draws it stays
   * shown while it is asked: hidden, it would hide the open question and leave it modal, every touch
   * refused (idiosyncrasies.md, the owner, 2026-12-22).
   */
  readonly onQuestionOpenChange?: ((isOpen: boolean) => void) | undefined;
}

/**
 * The player's ←, up to parent, the page of what plays (home where none is known): the player is
 * left (useBackPress). Over the film (isOverTheFilm), the same ← at the
 * overlay's top-left with the parent's name after it (R51, R58), the mark by which Up next's offer
 * hears a press on it to put itself away (up-next-offer.ts). Under the film, heading, the name of
 * what plays, after the ←, part of its press: a tap on the name goes up as one on the arrow does (the
 * owner, 2026-12-20: "the film title should be considered part of the back button").
 *
 * Given film, the way back (P2, P9): ‹, poster and two lines, one press, the ‹ where the bar's × stands
 * elsewhere (P3), with the overlay's mark too where isOverTheFilm. Given leaving, a guest's: a button
 * that asks P18's question, the membership ended only by its Leave (P17), the page told by onLeft as
 * the pop-up's Leave tells it. Given film and info, the bar's (D789): ‹ alone goes back, and the
 * poster and lines are a link of their own to the title's page, a press on them no way back (the
 * owner, 2026-12-22: "it's confusing if pressing it acts like a back button"); full screen's too
 * (D793), its overlay's mark on the two together.
 */
export function BackArrow(props: BackArrowProps): JSX.Element {
  const { t } = useTranslation();
  const { to, press } = useBackPress(props.parent);
  const isOver = props.isOverTheFilm === true;
  if (props.leaving !== undefined) {
    return <GuestsWayBack {...props} leaving={props.leaving} />;
  }
  const { film, info } = props;
  if (film !== undefined && info !== undefined) {
    return (
      <span
        className={`${classOf(props)} player-back--parted`}
        {...(isOver ? {} : beforeArrivalMark)}
      >
        <a
          href={routeHref(to)}
          className="player-back__back"
          aria-label={t("trail.back", { name: props.parent?.label ?? t("trail.home") })}
          onClick={press}
        >
          <WayBackArrow />
        </a>
        <Link to={info} className="player-back__info">
          <WayBackFilmShown film={film} />
        </Link>
      </span>
    );
  }
  return (
    <a
      href={routeHref(to)}
      className={classOf(props)}
      aria-label={t("trail.back", { name: props.parent?.label ?? t("trail.home") })}
      onClick={press}
      {...(isOver ? {} : beforeArrivalMark)}
    >
      <Inside {...props} />
    </a>
  );
}

/**
 * A guest's way back (P17): a button that asks P18's question, drawn beside it while asked, marked ×,
 * not ‹, for it leaves Watch Together (D800).
 */
function GuestsWayBack(props: BackArrowProps & { readonly leaving: GuestLeaving }): JSX.Element {
  const { t } = useTranslation();
  const leave = useLeaveQuestion(props.leaving, props.onQuestionOpenChange);
  return (
    <>
      <button
        type="button"
        className={classOf(props)}
        aria-label={t("together.leave")}
        aria-haspopup="dialog"
        disabled={leave.isBusy}
        onClick={leave.ask}
        {...(props.isOverTheFilm === true ? {} : beforeArrivalMark)}
      >
        <Inside {...props} isLeaving />
      </button>
      {leave.question}
    </>
  );
}

/** Whether the bare ← has the name of what plays after it, under the film. */
function isTitledOf(props: BackArrowProps): boolean {
  return props.isOverTheFilm !== true && props.film === undefined && props.heading !== undefined;
}

/** The way back's classes, by its form. */
function classOf(props: BackArrowProps): string {
  return [
    "player-back",
    props.isOverTheFilm === true ? overlayUpClass : "",
    isTitledOf(props) ? "player-back--titled" : "",
    props.film === undefined ? "" : "player-back--film",
  ]
    .filter((name) => name !== "")
    .join(" ");
}

/**
 * What the way back draws: its film's, or the ← with the parent's name over the film, or the heading;
 * a guest's (isLeaving) × in the place of the arrow (D800).
 */
function Inside(props: BackArrowProps & { readonly isLeaving?: boolean }): JSX.Element {
  const isLeaving = props.isLeaving === true;
  if (props.film !== undefined) {
    return <WayBackInside film={props.film} isLeaving={isLeaving} />;
  }
  return (
    <>
      {isLeaving ? <CloseIcon /> : <BackIcon />}
      {props.isOverTheFilm === true && props.parent !== undefined ? (
        <span className="player-overlay__title" aria-hidden>
          {props.parent.label}
        </span>
      ) : null}
      {isTitledOf(props) ? <h1 className="play__title">{props.heading}</h1> : null}
    </>
  );
}

/** The way back's film: ‹ (a guest's ×) in a 44 px box, the poster, the title and under it its line. */
function WayBackInside(props: {
  readonly film: WayBackFilm;
  readonly isLeaving: boolean;
}): JSX.Element {
  return (
    <>
      <WayBackArrow isLeaving={props.isLeaving} />
      <WayBackFilmShown film={props.film} />
    </>
  );
}

/** The way back's ‹, or a guest's × (isLeaving, D800), in a 44 px box. */
function WayBackArrow(props: { readonly isLeaving?: boolean }): JSX.Element {
  return (
    <span className="player-back__arrow">
      {props.isLeaving === true ? <CloseIcon /> : <BackIcon />}
    </span>
  );
}

/** The way back's film after its ‹: the poster, the title and under it its line. */
function WayBackFilmShown(props: { readonly film: WayBackFilm }): JSX.Element {
  const { film } = props;
  return (
    <>
      <span className="player-back__poster">
        <Poster sourceSha256={film.posterSha256} isTile />
      </span>
      <span className="player-back__words">
        <span className="player-back__title">{film.title}</span>
        {film.line === undefined ? null : <span className="player-back__line">{film.line}</span>}
      </span>
    </>
  );
}

/** What the way back's second line is made from (P9): any of it may be unknown. */
export interface WayBackFacts {
  readonly showName?: string | undefined;
  readonly seasonNumber?: number | undefined;
  readonly episodeNumber?: number | undefined;
  readonly year?: number | undefined;
  readonly genres?: readonly string[] | undefined;
}

/**
 * The way back's second line in full screen (P9): an episode's show and place, "The show · S1 E4"; a
 * film's year and first two genres, "2019 · Drama, Mystery", either alone where the other is
 * unknown; undefined where none is, the name standing alone.
 */
export function wayBackLine(t: TFunction, facts: WayBackFacts): string | undefined {
  const { showName, seasonNumber, episodeNumber, year } = facts;
  if (showName !== undefined && seasonNumber !== undefined && episodeNumber !== undefined) {
    return t("nowPlaying.wayBackEpisode", {
      show: showName,
      season: seasonNumber,
      episode: episodeNumber,
    });
  }
  if (showName !== undefined) {
    return showName;
  }
  const genres = (facts.genres ?? []).slice(0, 2).join(", ");
  if (year !== undefined && genres !== "") {
    return t("nowPlaying.wayBackYearAndGenres", { year: String(year), genres });
  }
  if (year !== undefined) {
    return String(year);
  }
  return genres === "" ? undefined : genres;
}
