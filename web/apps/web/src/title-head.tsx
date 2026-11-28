// SPDX-License-Identifier: MPL-2.0

import "./title-head.css";

import type { components } from "@orpheum/sdk";
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { dimToReadable } from "./backdrop-dimming.ts";
import { focusableSelector } from "./focus-engine.ts";
import { arrivalMark, arrivalValue, focusStartAttribute } from "./focus-navigation.ts";
import { Link } from "./link.tsx";
import { WideArt } from "./poster.tsx";

/**
 * The first screen of a film's, an episode's and a series' page, one template (ui-audit-2026-11-04.md
 * R8): the backdrop behind it, not a band above it; the art; then, in reading order, the line above
 * the name (an episode's series and season), the name, one line of facts (a film's and a series'
 * genres among them, GenreLinks), the status notes, the
 * actions row, its main action first and the page's arrival, so a remote's first OK plays (R1, R3),
 * and what it is about, clamped with More. What else the page has follows it. The actions row is a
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
  /** The line above the name: an episode's series and season, each a link up. */
  readonly above?: ReactNode;
  readonly name: string;
  /** The facts, each a span: the year, the length, the sound. */
  readonly facts: ReactNode;
  readonly notes?: ReactNode;
  /** The actions row: Play or Resume first, where there is one, then the rest. */
  readonly actions: ReactNode;
  /** Whether the actions row starts with something that plays the title: the page's arrival. */
  readonly hasMainAction: boolean;
  /** The "…" of what is rarely used, the actions row's last. */
  readonly more: ReactNode;
  readonly tagline?: string | undefined;
  readonly overview?: string | undefined;
}): JSX.Element {
  const { overflowRef, notesRef } = useNotesArrival(props.hasMainAction);
  return (
    <div className="title-head">
      <WideArt
        sourceSha256={props.backdropSha256}
        size="landscape-l"
        className="title-head__backdrop"
        onLoaded={dimToReadable}
      />
      <div className="title-head__body">
        {props.art}
        <div className="title-head__words">
          {props.above}
          <h1>{props.name}</h1>
          <p className="title-head__facts">{props.facts}</p>
          <div ref={notesRef} className="title-head__notes">
            {props.notes}
          </div>
          <div
            className="page-actions title-head__actions"
            data-focus-container=""
            {...(props.hasMainAction ? arrivalMark : {})}
          >
            {props.actions}
            <span
              ref={overflowRef}
              className="title-head__overflow"
              {...(props.hasMainAction ? {} : arrivalMark)}
            >
              {props.more}
            </span>
          </div>
          {props.tagline === undefined ? null : (
            <p className="title-head__tagline">{props.tagline}</p>
          )}
          {props.overview === undefined ? null : <Synopsis text={props.overview} />}
        </div>
      </div>
    </div>
  );
}

/**
 * A film's or a series' genres, one of its facts (b2.md Phase A): in its source's order, as the server
 * sends them, each a link to Films or Series filtered by it, the list pop-up's own genre address
 * (router.ts's ListFilters), so a remote reaches each as it does any link above the actions row.
 * Nothing where it has none, not even a separator: the facts are spaced by the line, not by words.
 */
export function GenreLinks(props: {
  readonly genres: readonly components["schemas"]["GenreBody"][] | null | undefined;
  /** The list each genre opens filtered: Films for a film's, Series for a series'. */
  readonly list: "films" | "series";
}): JSX.Element | null {
  const { t } = useTranslation();
  const genres = props.genres ?? [];
  if (genres.length === 0) {
    return null;
  }
  return (
    <span className="title-head__genres">
      {genres.map((genre, index) => (
        <Fragment key={genre.id}>
          {index === 0 ? null : t("title.genresBetween")}
          <Link to={{ screen: props.list, genre: genre.id }}>{genre.name}</Link>
        </Fragment>
      ))}
    </span>
  );
}

/**
 * Makes the notes the head's arrival where the title has nothing to play, its "…" offers nothing and
 * the notes say something (D420), a stop for focus then and only then; marked on the drawn head, as
 * what the "…" offers and what the notes say are decided by the components inside them.
 */
function useNotesArrival(hasMainAction: boolean): {
  readonly overflowRef: RefObject<HTMLSpanElement | null>;
  readonly notesRef: RefObject<HTMLDivElement | null>;
} {
  const overflowRef = useRef<HTMLSpanElement>(null);
  const notesRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const notes = notesRef.current;
    if (notes === null) {
      return;
    }
    const isArrival =
      !hasMainAction &&
      overflowRef.current?.querySelector(focusableSelector) === null &&
      notes.textContent.trim() !== "";
    if (isArrival) {
      notes.setAttribute(focusStartAttribute, arrivalValue);
      notes.tabIndex = 0;
    } else {
      notes.removeAttribute(focusStartAttribute);
      notes.removeAttribute("tabindex");
    }
  });
  return { overflowRef, notesRef };
}

/**
 * What a title is about, clamped to a few lines with More, which shows the rest, and Less: offered
 * only where the text runs past the clamp, measured as laid out (ui-audit-2026-11-04.md §3).
 */
export function Synopsis(props: { readonly text: string }): JSX.Element {
  const { t } = useTranslation();
  const ref = useRef<HTMLParagraphElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  // Measured as laid out, before the first frame is painted, and again as its width changes: first
  // measured as it was observed, after the first paint, More came a frame late and pushed down what
  // is under it (the late-redraws audit, 2026-11-28).
  useLayoutEffect(() => {
    if (ref.current === null || isOpen) {
      return undefined;
    }
    setIsClamped(ref.current.scrollHeight > ref.current.clientHeight + 1);
    const text = ref.current;
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const resizes = new ResizeObserver(() => {
      setIsClamped(text.scrollHeight > text.clientHeight + 1);
    });
    resizes.observe(text);
    return () => {
      resizes.disconnect();
    };
  }, [props.text, isOpen]);
  return (
    <div className="title-head__synopsis">
      <p ref={ref} id="title-synopsis" className={isOpen ? undefined : "title-head__clamped"}>
        {props.text}
      </p>
      {isClamped || isOpen ? (
        <button
          type="button"
          className="title-head__more"
          aria-expanded={isOpen}
          aria-controls="title-synopsis"
          onClick={() => {
            setIsOpen(!isOpen);
          }}
        >
          {isOpen ? t("title.synopsisLess") : t("title.synopsisMore")}
        </button>
      ) : null}
    </div>
  );
}
