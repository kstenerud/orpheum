// SPDX-License-Identifier: MPL-2.0

import { fromTheStart, itemRoute, resumes, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import { BusyGroup } from "./busy-group.tsx";
import "./continue-watching.css";

import type { OrderingPlace } from "@orpheum/sdk/episode-place";
import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { StatusTray } from "./status-cues.tsx";
import { useItemHiding } from "./home-read.ts";
import { PosterCard, PosterDetail } from "./poster-card.tsx";
import { PosterRow } from "./poster-row.tsx";
import type { Resource } from "./use-resource.ts";
import { useWarmsUpOnPress } from "./warm-on-press.ts";
import { placeCode } from "./episode-place.ts";
import { useFocusAfterHide } from "./focus-after-hide.ts";
import type { HomeRows } from "./home-read.ts";

/** One row of Continue Watching or Next Up, as the server sends it. */
export type ContinueWatchingRow = components["schemas"]["InProgressBody"];

/**
 * Which of Home's rows of things to play at once (D188): Continue Watching, what the person stopped
 * in the middle of, or Next Up, each series' next episode for them (plans/b1.md §A). The two share
 * a card, its hide and its undo; each has its own heading and hidden message.
 */
export type PlayRowKind = "continueWatching" | "nextUp";

/** The id of a play row's heading, which names its section. */
const headingIds: Readonly<Record<PlayRowKind, string>> = {
  continueWatching: "continue-watching-heading",
  nextUp: "next-up-heading",
};

/** How much of the file is watched, as a whole percent, or undefined when its length is unknown. */
export function watchedPercent(
  row: Pick<ContinueWatchingRow, "positionMs" | "durationMs">,
): number | undefined {
  if (row.durationMs <= 0) {
    return undefined;
  }
  return Math.min(100, Math.round((row.positionMs * 100) / row.durationMs));
}

/** An episode's series, place and own name, for naming its row. */
export interface EpisodeNaming {
  readonly seriesName: string;
  readonly seasonNumber: number;
  readonly episodeNumber: number;
  readonly episodeName: string;
  /**
   * Its place in the ordering the person watches its series in, "Disc 2 · 3", when that is not
   * aired and holds it (episode-orderings.md §7 Q8); else the aired season and number name it.
   */
  readonly place?: string | undefined;
}

/** What a row is called: a film's name, or an episode's series, place and name. */
export function rowName(
  row: Pick<ContinueWatchingRow, "name" | "episode">,
  formatEpisodeName: (episode: EpisodeNaming) => string,
  formatPlace: (ordering: string, place: OrderingPlace) => string = () => "",
): string {
  if (row.episode === undefined) {
    return row.name;
  }
  const { seriesName, seasonNumber, episodeNumber, ordering, inOrdering } = row.episode;
  const place =
    ordering === undefined || inOrdering === undefined
      ? undefined
      : formatPlace(ordering, inOrdering);
  return formatEpisodeName({
    seriesName,
    seasonNumber,
    episodeNumber,
    episodeName: row.name,
    place,
  });
}

/**
 * How a row is named where it is shown, Continue Watching's card and the idle bar's last played
 * (now-playing-idle.tsx): its film's name, or its series, place in the watched ordering and name.
 */
export function useRowNamer(): (row: ContinueWatchingRow) => string {
  const { t } = useTranslation();
  return (row) =>
    rowName(
      row,
      (episode) =>
        episode.place === undefined
          ? t("continueWatching.episode", { ...episode })
          : t("continueWatching.episodeInOrdering", { ...episode }),
      (ordering, place) => placeCode(t, ordering, place),
    );
}

/**
 * The rows of Continue Watching or Next Up (kind), each playing its file at once when chosen (D188),
 * with a way to hide it; and after a hide, a way to undo it, focus moved off the hidden card by
 * useFocusAfterHide.
 */
export function ContinueWatchingView(props: {
  readonly kind: PlayRowKind;
  readonly rows: readonly ContinueWatchingRow[];
  readonly hiddenName: string | undefined;
  readonly onHide: (row: ContinueWatchingRow) => void;
  readonly onUndo: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { kind, rows } = props;
  const { sectionRef, undoRef, hide } = useFocusAfterHide(rows, props.onHide);
  // A tile's press warms its film up as it goes to play it (warm-on-press.ts).
  const warmsUp = useWarmsUpOnPress((fileId) =>
    rows.some((row) => row.unavailable === undefined && row.fileId === fileId),
  );
  const nameOf = useRowNamer();
  if (rows.length === 0 && props.hiddenName === undefined) {
    return null;
  }
  return (
    <section
      ref={sectionRef}
      className="continue-watching"
      aria-labelledby={headingIds[kind]}
      onClickCapture={warmsUp}
    >
      <h2 id={headingIds[kind]}>{t(`${kind}.heading`)}</h2>
      {props.hiddenName === undefined ? null : (
        <output className="continue-watching__hidden">
          {t(`${kind}.hidden`, { name: props.hiddenName })}{" "}
          <button ref={undoRef} type="button" onClick={props.onUndo}>
            {t("continueWatching.undo")}
          </button>
        </output>
      )}
      <PosterRow isArrival headingId={headingIds[kind]}>
        {rows.map((row) => (
          <ContinueWatchingRowView
            key={row.id}
            row={row}
            name={nameOf(row)}
            isResumed={kind === "continueWatching"}
            onHide={hide}
          />
        ))}
      </PosterRow>
    </section>
  );
}

/** Where a row's card leads: its file played, resumed or from the beginning, or else its page. */
function rowRoute(row: ContinueWatchingRow, isResumed: boolean): Route {
  return row.unavailable === undefined
    ? {
        screen: "play",
        fileId: row.fileId,
        itemId: row.id,
        start: isResumed ? resumes : fromTheStart,
      }
    : { screen: "title", itemId: row.id };
}

/**
 * One row: its file played at once when chosen, from where its person stopped in Continue Watching
 * and from the beginning in Next Up (D743 §4), or, when it cannot be played now, its page, which
 * says why (D241 §3); and Go to title and Hide in the card's own "…" (poster-card.tsx, D597, D755
 * §3): a badge over its poster where a pointer or a finger presses, a long press of OK where a
 * remote does, and no stop of its own above the card, so Down leaves the row in one press
 * (ui-audit-2026-11-04.md §3, Home).
 */
function ContinueWatchingRowView(props: {
  readonly row: ContinueWatchingRow;
  readonly name: string;
  /** Whether it plays from where its person stopped, Continue Watching's, else from the beginning, Next Up's (D743 §4). */
  readonly isResumed: boolean;
  readonly onHide: (row: ContinueWatchingRow) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { row } = props;
  const percent = watchedPercent(row);
  return (
    <PosterCard
      to={rowRoute(row, props.isResumed)}
      posterSha256={row.posterSha256}
      noPosterStillSha256={row.noPosterStillSha256}
      name={props.name}
      details={
        <>
          {row.unavailable === undefined ? null : (
            <PosterDetail>{t("title.unavailableNow")}</PosterDetail>
          )}
          {row.fileName === undefined ? null : <PosterDetail>{row.fileName}</PosterDetail>}
        </>
      }
      progress={
        percent === undefined
          ? undefined
          : { percent, label: t("continueWatching.watched", { percent }) }
      }
      cues={<StatusTray subject={row} />}
      more={{
        label: t("continueWatching.more", { name: props.name }),
        actions: [
          // The row plays at once, so its ⋮ leads to its title's page (D755 §3).
          {
            key: "go-to-title",
            label: t("continueWatching.goToTitle"),
            onChoose: () => {
              navigation.go(itemRoute(row.kind, row.id));
            },
          },
          {
            key: "hide",
            label: t("continueWatching.hide"),
            onChoose: () => {
              props.onHide(row);
            },
          },
        ],
      }}
    />
  );
}

/**
 * Continue Watching or Next Up (kind), of Home's read (home), with hide and undo; a hide or an undo
 * reads Home again (reload).
 */
export function ContinueWatching(props: {
  readonly kind: PlayRowKind;
  readonly home: Resource<HomeRows>;
  readonly reload: () => void;
}): JSX.Element | null {
  const { kind, home, reload } = props;
  const [hiddenRow, setHiddenRow] = useState<ContinueWatchingRow | undefined>(undefined);
  const hiding = useItemHiding(reload);
  if (home.state !== "loaded") {
    return null; // the lists below say when the server cannot be reached
  }
  const setRowHidden = (row: ContinueWatchingRow, isHidden: boolean): void => {
    hiding.setHidden({ itemId: row.id, isHidden }, () => {
      setHiddenRow(isHidden ? row : undefined);
    });
  };
  return (
    <BusyGroup isBusy={hiding.isBusy}>
      <ContinueWatchingView
        kind={kind}
        rows={home.value[kind] ?? []}
        hiddenName={hiddenRow?.name}
        onHide={(row) => {
          setRowHidden(row, true);
        }}
        onUndo={() => {
          if (hiddenRow !== undefined) {
            setRowHidden(hiddenRow, false);
          }
        }}
      />
    </BusyGroup>
  );
}
