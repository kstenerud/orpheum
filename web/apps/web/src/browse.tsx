// SPDX-License-Identifier: MPL-2.0

import "./browse.css";

import { memo, use, useMemo, useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { RailStandContext } from "./rail-letters.ts";
import { ButtonByRole } from "./button-by-role.tsx";
import { listAttribute } from "./focus-alongside.ts";
import { growsAttribute } from "./focus-engine.ts";
import { arrivalMark } from "./focus-navigation.ts";
import {
  toComePlaceAttribute,
  useFirstToCome,
  useFocusedToComeKept,
  useRailFollowsFocus,
} from "./browse-grid-focus.ts";
import { dateText } from "./date-time-text.ts";
import { unavailableText } from "./problem.ts";
import { StatusTray } from "./status-cues.tsx";
import { PosterCard, PosterDetail } from "./poster-card.tsx";
import { isPictureAlone, PosterWaiting, Still } from "./poster.tsx";
import { itemRoute } from "./router.ts";
import { useAskedWhenNear } from "./asked-when-near.ts";
import { useTilesInView } from "./tile-interest.ts";
import type { Remembered } from "./remembered.ts";
import { rememberedInTheSession } from "./remembered.ts";
import type { ReadPage } from "./use-pages.ts";
import { useRovingTabStop } from "./roving-tab-stop.ts";
import { usePostersFilledAhead, type ArtAhead } from "./posters-filled-ahead.ts";
import { rowsWithPosters, useGridColumns } from "./grid-columns.ts";
import { IsAdminContext } from "./is-admin.ts";
import type { Entry } from "./items-pages.ts";

/** Which titles a row or a grid holds all of: films or series (Home's rows). */
export type BrowseKind = "film" | "series";

/**
 * How many lists the tab keeps, each read whole (D475): a few, as a list of a thousand is a few
 * hundred kilobytes, where a film's page is a few.
 */
const listsKeptAtMost = 5;

/**
 * The lists read whole kept in the tab, by what each lists: a library's page's, so Back draws one at
 * once, its focus put back, while it is read again (D475).
 */
export const listsKept: Remembered<ReadPage<Entry>[]> = rememberedInTheSession(listsKeptAtMost);

/**
 * A grid of films, series or other videos, each a poster or a 16:9 tile with its name and year or
 * date under it. kind, given, is every entry's; left out, each entry's own says it, as a library's
 * page has it (D349 §9.1).
 *
 * toCome blank posters after them stand for the entries whose pages have not come, so the list has
 * its room and Down from the last row moves on into it at once (the owner, 2026-11-11); the first
 * asks for the next page through onNearEnd as it nears the view, as EndOfList asks, and one focused
 * as its entry comes hands focus to the entry in its place.
 */
export function PosterGrid(props: {
  readonly kind?: BrowseKind | undefined;
  readonly entries: readonly Entry[];
  /** Watches each poster, by its place, for the list to know which are in view (usePages). */
  readonly watchItemAt?: ((index: number) => (element: Element | null) => void) | undefined;
  /** Whether the list's next page is loading: Down from the last row then stays in the grid. */
  readonly isLoadingMore?: boolean;
  /** How many entries are still to come, each a blank poster until it does; none by default. */
  readonly toCome?: number;
  /** Asks for the next page, as the first blank poster nears the view. */
  readonly onNearEnd?: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  // The tiles in view say so, which raises the work their pictures need (D362 §4).
  const tiles = useTilesInView(
    useMemo(() => props.entries.map(entryId), [props.entries]),
    props.watchItemAt,
  );
  const gridRef = useRef<HTMLUListElement>(null);
  useFocusedToComeKept(gridRef, props.entries);
  useRovingTabStop(gridRef);
  useRailFollowsFocus(gridRef, props.entries, use(RailStandContext));
  usePostersFilledAhead(
    gridRef,
    useMemo(() => props.entries.map(artAheadOf), [props.entries]),
  );
  const besidePoster = useBesidePoster(gridRef, props.entries, props.toCome ?? 0);
  const loaded = props.entries.length;
  const firstToCome = useFirstToCome(gridRef, loaded);
  useAskedWhenNear(firstToCome, props.onNearEnd ?? doNothing, props.isLoadingMore === true);
  const label = t("common.loading");
  return (
    <>
      {tiles.interest}
      <ul
        ref={gridRef}
        className="poster-grid"
        data-focus-container=""
        {...{ [listAttribute]: "" }}
        {...(props.isLoadingMore === true ? { [growsAttribute]: "down" } : {})}
        {...arrivalMark}
      >
        {props.entries.map((entry, index) => (
          <GridPoster
            key={entry.id}
            kind={props.kind}
            entry={entry}
            watch={tiles.watchAt(index)}
            isBesidePoster={besidePoster[index] === true}
          />
        ))}
        {Array.from({ length: props.toCome ?? 0 }, (_, offset) => (
          <PosterToCome
            key={`to-come-${String(loaded + offset)}`}
            place={loaded + offset}
            label={label}
          />
        ))}
      </ul>
    </>
  );
}

/**
 * The art an entry's card shows, as its poster or still, to fill in ahead (EntryPoster, PosterCard):
 * an other video's poster where it has one, else its 16:9 picture (D495 §1, D496).
 */
function artAheadOf(entry: Entry): ArtAhead | undefined {
  if (isPictureAlone(entry)) {
    return entry.landscapeSha256 === undefined
      ? undefined
      : { sourceSha256: entry.landscapeSha256, kind: "still" };
  }
  if (entry.posterSha256 !== undefined) {
    return { sourceSha256: entry.posterSha256, kind: "poster" };
  }
  return entry.noPosterStillSha256 === undefined
    ? undefined
    : { sourceSha256: entry.noPosterStillSha256, kind: "still" };
}

function doNothing(): void {
  // No list to ask: a grid with no more to come.
}

/**
 * A blank poster where an entry not yet come will be: the room its card takes, a button so an arrow
 * moves on into it, which does nothing pressed. A button by role (ButtonByRole): Down into the
 * blanks while the list is still being drawn was a <button>'s focus at each press, which Silk on a
 * Fire TV pays for with a layout of the whole page (idiosyncrasies.md).
 */
const PosterToCome = memo(function PosterToCome(props: {
  readonly place: number;
  readonly label: string;
}): JSX.Element {
  return (
    <li className="poster-card poster-card--to-come" {...{ [toComePlaceAttribute]: props.place }}>
      <ButtonByRole className="poster-card__link" aria-disabled="true" aria-label={props.label}>
        <span className="poster-card__art">
          <PosterWaiting />
        </span>
        <span className="poster-card__name">{"\u00a0"}</span>
        <span className="poster-card__detail">{"\u00a0"}</span>
      </ButtonByRole>
    </li>
  );
});

/**
 * One poster with its name, year and cues. A poll that changes one entry draws that one again, as
 * usePages keeps each unchanged entry the very one shown before.
 */
const GridPoster = memo(function GridPoster(props: {
  readonly kind: BrowseKind | undefined;
  readonly entry: Entry;
  readonly watch: ((element: Element | null) => void) | undefined;
  readonly isBesidePoster: boolean;
}): JSX.Element {
  const { entry, kind, watch, isBesidePoster } = props;
  return <EntryPoster kind={kind} entry={entry} watch={watch} isBesidePoster={isBesidePoster} />;
});

/**
 * For each entry of the grid, by its place, whether its row holds an upright poster (D495 §4): a
 * poster still to come is one, as it is drawn upright until its entry comes.
 */
function useBesidePoster(
  gridRef: RefObject<HTMLElement | null>,
  entries: readonly Entry[],
  toCome: number,
): readonly boolean[] {
  const columns = useGridColumns(gridRef);
  return useMemo(
    () =>
      rowsWithPosters(
        [...entries.map(isUprightCard), ...Array.from({ length: toCome }, () => true)],
        columns,
      ),
    [entries, toCome, columns],
  );
}

/**
 * Whether an entry's card is an upright poster: a film's and a series' always, with or without a
 * poster, and an other video's where it has one; an other video with none is its 16:9 still alone
 * (D495, D496).
 */
function isUprightCard(entry: Entry): boolean {
  return !isPictureAlone(entry);
}

/**
 * A film's, a series' or an other video's poster as every list shows it: its page, its year or
 * date, its status cues, and how far in it is watched when partway. kind, left out, is the entry's
 * own.
 */
export function EntryPoster(props: {
  readonly kind?: BrowseKind | undefined;
  readonly entry: Entry;
  readonly watch?: ((element: Element | null) => void) | undefined;
  /** Whether its row holds an upright poster: a 16:9 still then stands centred in its height. */
  readonly isBesidePoster?: boolean;
}): JSX.Element {
  // The card's one translation: each a poster card mounts builds react-i18next a copy of the i18n
  // object, and a page of 60 cards made them about a third of its render on the Fire TV (2026-11-11).
  const { t, i18n } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const { entry } = props;
  const kind = props.kind ?? entry.kind;
  const percent = watchedPercentOf(entry);
  return (
    <PosterCard
      to={itemRoute(kind, entry.id)}
      posterSha256={entry.posterSha256}
      noPosterStillSha256={entry.noPosterStillSha256}
      art={
        isPictureAlone(entry) ? (
          <Still
            sourceSha256={entry.landscapeSha256}
            className="poster-card__tile"
            isNoPosterMarked
          />
        ) : undefined
      }
      isArtInPosterHeight={!isUprightCard(entry) && props.isBesidePoster === true}
      name={entry.name}
      details={entryDetails(entry, t, { language: i18n.language, isAdmin })}
      isDimmed={entry.unavailable !== undefined}
      cues={<StatusTray subject={entry} />}
      progress={
        percent === undefined
          ? undefined
          : { percent, label: t("continueWatching.watched", { percent }) }
      }
      watch={props.watch}
    />
  );
}

/**
 * How far in a film or series is watched, a whole percent, as the server says it: a film by its
 * partway file, a series by its episodes finished of those it has (the owner, 2026-10-25: "For
 * series, the progress bar at the bottom shows how far along they have watched"); none for one not
 * begun.
 */
export function watchedPercentOf(entry: Entry): number | undefined {
  if (entry.kind !== "series") {
    return entry.watchedPercent;
  }
  const { episodeCount, finishedEpisodeCount } = entry;
  if (episodeCount === undefined || finishedEpisodeCount === undefined || episodeCount === 0) {
    return undefined;
  }
  return Math.round((finishedEpisodeCount * 100) / episodeCount);
}

/**
 * The lines under a title's name: a film's or series' year, an other video's recorded date (D349
 * §9.1), and that it cannot play now.
 */
function entryDetails(
  entry: Entry,
  t: TFunction,
  reader: { readonly language: string; readonly isAdmin: boolean },
): JSX.Element {
  return (
    <>
      {entry.year === undefined ? null : (
        <PosterDetail>{t("browse.year", { year: entry.year })}</PosterDetail>
      )}
      {entry.kind === "series" || entry.recorded === undefined ? null : (
        <PosterDetail>{dateText(entry.recorded.recordedAtMs, reader.language)}</PosterDetail>
      )}
      {entry.unavailable === undefined ? null : (
        <PosterDetail title={unavailableText(t, entry.unavailable, reader.isAdmin)}>
          {t("title.unavailableNow")}
        </PosterDetail>
      )}
    </>
  );
}

/** An entry's id, by which a list shows an entry read twice once, and its tile says it is in view. */
const entryId = (entry: Entry): number => entry.id;
