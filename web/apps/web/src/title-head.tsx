// SPDX-License-Identifier: MPL-2.0

import "./title-head.css";

import type { components } from "@orpheum/sdk/gen/api";
import { Fragment, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { dimToReadable } from "./backdrop-dimming.ts";
import { FoldedText } from "./folded-text.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { useNotesArrival } from "./notes-arrival.ts";
import { Link } from "./link.tsx";
import { useIsArtWrapped } from "./title-head-hooks.ts";
import { WideArt } from "./poster.tsx";
import { useLibraryContext } from "./up-trail-hooks.ts";
import { libraryCrumb, type LibraryName } from "./upward.ts";

/**
 * The first screen of a film's, an episode's and a series' page, one template (ui-audit-2026-11-04.md
 * R8): the backdrop behind it, not a band above it; the name, above the art (D795); the art, and
 * under it one line of facts (the year, then the genres, GenreLinks; D797); beside it, in reading
 * order, the status notes, the actions row, its
 * main action the page's arrival, so a remote's first OK plays (R1, R3), though a title's Previous
 * is drawn before it (before); and what it is about, clamped with More beside the art, or whole
 * under it (isOverviewWhole, plans/info-page-revamp.md). What else the page has follows it. The
 * actions row is a
 * focus container, a row as a poster row is: Right at its end goes nowhere (Q3), where it fell back
 * off its line to whatever lay to the right further down the page (a series' season's Mark as
 * watched, half a screen below). A title with nothing to play has no main action, and arrives on its
 * "…" instead, so an OK opens a menu and never changes anything (D418 §7): not on Mark as watched,
 * the row's first then. Where it has no "…" either, it arrives on its notes, which say why it cannot
 * play (D420): OK there does nothing, and one press reaches the row. Where those say nothing, the
 * head is no arrival.
 */
export function TitleHead(props: {
  readonly backdropSha256: string | undefined;
  /** The poster, or an episode's still. */
  readonly art: ReactNode;
  readonly name: string;
  /** The facts, each a span: the year, then the genres (D795). */
  readonly facts: ReactNode;
  readonly notes?: ReactNode;
  /** The line above the actions row: its timing (TitleProgress, D790, D795). */
  readonly progress?: ReactNode;
  /**
   * What the actions row has before its main action, never the arrival: a title's Previous
   * (plans/info-page-revamp.md, "The action buttons").
   */
  readonly before?: ReactNode;
  /** The actions row: Play or Resume first, where there is one, then the rest. */
  readonly actions: ReactNode;
  /** Whether the actions start with something that plays the title: the page's arrival. */
  readonly hasMainAction: boolean;
  /** The "…" of what is rarely used, the actions row's last. */
  readonly more: ReactNode;
  readonly tagline?: string | undefined;
  readonly overview?: string | undefined;
  /**
   * Whether what it is about is shown whole under the art, with no More, as a film's and an episode's
   * page has it (plans/info-page-revamp.md, the owner, 2026-11-26); else clamped beside it.
   */
  readonly isOverviewWhole?: boolean;
}): JSX.Element {
  const { overflowRef, notesRef } = useNotesArrival(props.hasMainAction);
  const isOverviewWhole = props.isOverviewWhole === true;
  const about = (
    <About tagline={props.tagline} overview={props.overview} isOverviewWhole={isOverviewWhole} />
  );
  return (
    <div className="title-head">
      <WideArt
        sourceSha256={props.backdropSha256}
        size="landscape-l"
        className="title-head__backdrop"
        onLoaded={dimToReadable}
      />
      <h1 className="title-head__name">{props.name}</h1>
      <div className={bodyClassOf(useIsArtWrapped())}>
        <div className="title-head__art">
          {props.art}
          <p className="title-head__facts">{props.facts}</p>
        </div>
        <div className="title-head__words">
          <div ref={notesRef} className="title-head__notes">
            {props.notes}
          </div>
          {props.progress}
          <div className="page-actions title-head__actions" data-focus-container="">
            {props.before}
            {/* Its holder marks the arrival, the first control in it, past what comes before it. */}
            <span className="title-head__main" {...(props.hasMainAction ? arrivalMark : {})}>
              {props.actions}
            </span>
            <span
              ref={overflowRef}
              className="title-head__overflow"
              {...(props.hasMainAction ? {} : arrivalMark)}
            >
              {props.more}
            </span>
          </div>
          {isOverviewWhole ? null : about}
        </div>
      </div>
      {isOverviewWhole ? <div className="title-head__about">{about}</div> : null}
    </div>
  );
}

/** The classes of a title's art and words: the words wrapped round the art, on a phone (useIsArtWrapped). */
function bodyClassOf(isArtWrapped: boolean): string {
  return isArtWrapped ? "title-head__body title-head__body--wrapped" : "title-head__body";
}

/** What a title is about: its tagline, then its overview, whole or clamped with More (Synopsis). */
function About(props: {
  readonly tagline: string | undefined;
  readonly overview: string | undefined;
  readonly isOverviewWhole: boolean;
}): JSX.Element {
  const { tagline, overview } = props;
  let text: ReactNode = null;
  if (overview !== undefined) {
    text = props.isOverviewWhole ? <p>{overview}</p> : <Synopsis text={overview} />;
  }
  return (
    <>
      {tagline === undefined ? null : <p className="title-head__tagline">{tagline}</p>}
      {text}
    </>
  );
}

/**
 * A series' or a film's genres, its facts' after its year (b2.md Phase A, D795): in its source's
 * order, as the server
 * sends them, each a link to the title's library's page filtered by it (D722: the library the person
 * came through, else the first listing it, as Up goes), the list pop-up's own genre address
 * (router.ts's ListFilters), so a remote reaches each as it does any link above the actions row.
 * Nothing where it has none, not even a separator: the facts are spaced by the line, not by words.
 */
export function GenreLinks(props: {
  readonly genres: readonly components["schemas"]["GenreBody"][] | null | undefined;
  /** The libraries listing the title, as the server sends them; each genre opens one filtered. */
  readonly libraries: readonly LibraryName[] | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const up = libraryCrumb(props.libraries, useLibraryContext()).to;
  const library = up.screen === "browse" ? up.library : undefined;
  const genres = props.genres ?? [];
  if (genres.length === 0) {
    return null;
  }
  return (
    <span className="title-head__genres">
      {genres.map((genre, index) => (
        <Fragment key={genre.id}>
          {index === 0 ? null : t("title.genresBetween")}
          <Link
            to={
              library === undefined
                ? { screen: "browse", genre: genre.id }
                : { screen: "browse", library, genre: genre.id }
            }
          >
            {genre.name}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}

/**
 * What a title is about, clamped to three lines with More, which shows the rest, and Less: offered
 * only where the text runs past the clamp (FoldedText).
 */
export function Synopsis(props: { readonly text: string }): JSX.Element {
  const { t } = useTranslation();
  return (
    <FoldedText
      text={props.text}
      more={t("title.synopsisMore")}
      less={t("title.synopsisLess")}
      id="title-synopsis"
      className="title-head__synopsis"
      moreClassName="title-head__more"
    />
  );
}
