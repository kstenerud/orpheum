// SPDX-License-Identifier: MPL-2.0

import { resumes } from "./router.ts";
import { BusyGroup } from "./busy-group.tsx";
import { useRequest } from "./use-request.ts";
import { idempotent } from "./idempotent.ts";
import "./continue-watching.css";

import type { Api, components, OrderingPlace } from "@orpheum/sdk";
import { useEffect, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { StatusTray } from "./status-cues.tsx";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { PosterCard, PosterDetail } from "./poster-card.tsx";
import { PosterRow } from "./poster-row.tsx";
import { useServices } from "./services.tsx";
import type { Resource } from "./use-resource.ts";
import { useWarmsUpOnPress } from "./warm-on-press.ts";
import { placeCode } from "./episode-place.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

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

/** Home's rows, as the server sends them, every one in one answer (D476, principles §30). */
export type HomeRows = components["schemas"]["HomeOutputBody"];

/** Reads Home's rows: Continue Watching, Next Up, the newest films and the newest series. */
export async function loadHome(api: Api, signal?: AbortSignal): Promise<HomeRows> {
  return dataOrThrow(await api.GET("/home", { signal: signal ?? null }));
}

/** Hides a work from Continue Watching or Next Up when isHidden, or brings it back (D188). */
export async function setItemHidden(
  api: Api,
  item: { readonly itemId: number; readonly isHidden: boolean },
  idempotencyKey: string,
): Promise<void> {
  const { itemId, isHidden } = item;
  const options = { params: { path: { id: itemId } } };
  throwIfRefused(
    isHidden
      ? await api.PUT("/items/{id}/hidden", { ...options, ...idempotent(idempotencyKey) })
      : await api.DELETE("/items/{id}/hidden", options),
  );
}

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

/** A hide waiting for the rows without its row, and the row whose card focus then goes to. */
interface FocusAfterHide {
  readonly hiddenId: number;
  readonly nextId: number | undefined;
}

/**
 * Where focus goes once a hidden row is gone (D419 §3): the card after it, or before it when it was
 * the last, or Undo when no card is left; nothing moves when the hide was refused and the row stays.
 */
function useFocusAfterHide(
  rows: readonly ContinueWatchingRow[],
  onHide: (row: ContinueWatchingRow) => void,
): {
  readonly sectionRef: RefObject<HTMLElement | null>;
  readonly undoRef: RefObject<HTMLButtonElement | null>;
  readonly hide: (row: ContinueWatchingRow) => void;
} {
  const sectionRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef<FocusAfterHide | undefined>(undefined);
  useEffect(() => {
    const pending = pendingRef.current;
    if (pending === undefined) {
      return;
    }
    pendingRef.current = undefined;
    if (rows.some((row) => row.id === pending.hiddenId)) {
      return;
    }
    const nextIndex = rows.findIndex((row) => row.id === pending.nextId);
    const card =
      nextIndex < 0
        ? undefined
        : sectionRef.current?.querySelectorAll<HTMLElement>(".poster-card__link")[nextIndex];
    focusWithTheBrowsersRing(card ?? undoRef.current);
  }, [rows]);
  const hide = (row: ContinueWatchingRow): void => {
    const index = rows.indexOf(row);
    pendingRef.current = { hiddenId: row.id, nextId: (rows[index + 1] ?? rows[index - 1])?.id };
    onHide(row);
  };
  return { sectionRef, undoRef, hide };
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
  if (rows.length === 0 && props.hiddenName === undefined) {
    return null;
  }
  const nameOf = (row: ContinueWatchingRow): string =>
    rowName(
      row,
      (episode) =>
        episode.place === undefined
          ? t("continueWatching.episode", { ...episode })
          : t("continueWatching.episodeInOrdering", { ...episode }),
      (ordering, place) => placeCode(t, ordering, place),
    );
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
      <PosterRow isArrival>
        {rows.map((row) => (
          <ContinueWatchingRowView key={row.id} row={row} name={nameOf(row)} onHide={hide} />
        ))}
      </PosterRow>
    </section>
  );
}

/**
 * One row: its file played at once when chosen, or, when it cannot be played now, its page, which
 * says why (D241 §3); and Hide in the card's own "…" (poster-card.tsx, D597): a badge over its
 * poster where a pointer or a finger presses, a long press of OK where a remote does, and no stop of
 * its own above the card, so Down leaves the row in one press (ui-audit-2026-11-04.md §3, Home).
 */
function ContinueWatchingRowView(props: {
  readonly row: ContinueWatchingRow;
  readonly name: string;
  readonly onHide: (row: ContinueWatchingRow) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { row } = props;
  const percent = watchedPercent(row);
  return (
    <PosterCard
      to={
        row.unavailable === undefined
          ? { screen: "play", fileId: row.fileId, itemId: row.id, start: resumes }
          : { screen: "title", itemId: row.id }
      }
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
  const { api } = useServices();
  const { kind, home, reload } = props;
  const [hiddenRow, setHiddenRow] = useState<ContinueWatchingRow | undefined>(undefined);
  // A refusal shows the rows as the server has them, as success does.
  const hiding = useRequest(() => "");
  if (home.state !== "loaded") {
    return null; // the lists below say when the server cannot be reached
  }
  const setRowHidden = (row: ContinueWatchingRow, isHidden: boolean): void => {
    hiding.runRequest(async (idempotencyKey) => {
      try {
        await setItemHidden(api, { itemId: row.id, isHidden }, idempotencyKey);
        setHiddenRow(isHidden ? row : undefined);
      } finally {
        reload(); // a refusal shows the row as the server has it
      }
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
