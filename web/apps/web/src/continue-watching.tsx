// SPDX-License-Identifier: MPL-2.0

import { fromTheStart, resumes, type Route } from "./router.ts";
import "./continue-watching.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { StatusTray } from "./status-cues.tsx";
import { PosterCard, PosterDetail } from "./poster-card.tsx";
import { PosterRow } from "./poster-row.tsx";
import type { Resource } from "./use-resource.ts";
import { useWarmsUpOnPress } from "./warm-on-press.ts";
import type { HomeRows } from "./home-read.ts";
import { useRowNamer, type ContinueWatchingRow } from "./continue-watching-hooks.ts";

/**
 * Which of Home's rows of things to play at once (D188): Continue Watching, what the person stopped
 * in the middle of, or Next Up, each series' next episode for them (plans/b1.md §A). The two share
 * a card; each has its own heading.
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

/**
 * The rows of Continue Watching or Next Up (kind), each playing its file at once when chosen (D188),
 * the card offering nothing more (D808).
 */
export function ContinueWatchingView(props: {
  readonly kind: PlayRowKind;
  readonly rows: readonly ContinueWatchingRow[];
}): JSX.Element | null {
  const { t } = useTranslation();
  const { kind, rows } = props;
  // A tile's press warms its film up as it goes to play it (warm-on-press.ts).
  const warmsUp = useWarmsUpOnPress((fileId) =>
    rows.some((row) => row.unavailable === undefined && row.fileId === fileId),
  );
  const nameOf = useRowNamer();
  if (rows.length === 0) {
    return null;
  }
  return (
    <section
      className="continue-watching"
      aria-labelledby={headingIds[kind]}
      onClickCapture={warmsUp}
    >
      <h2 id={headingIds[kind]}>{t(`${kind}.heading`)}</h2>
      <PosterRow isArrival headingId={headingIds[kind]}>
        {rows.map((row) => (
          <ContinueWatchingRowView
            key={row.id}
            row={row}
            name={nameOf(row)}
            isResumed={kind === "continueWatching"}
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
 * says why (D241 §3). The card has no "…": no badge over its poster, and nothing at a long press
 * of OK or the Menu key (D808, amending D755 §3 and D597 for Home's cards).
 */
function ContinueWatchingRowView(props: {
  readonly row: ContinueWatchingRow;
  readonly name: string;
  /** Whether it plays from where its person stopped, Continue Watching's, else from the beginning, Next Up's (D743 §4). */
  readonly isResumed: boolean;
}): JSX.Element {
  const { t } = useTranslation();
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
    />
  );
}

/** Continue Watching or Next Up (kind), of Home's read (home). */
export function ContinueWatching(props: {
  readonly kind: PlayRowKind;
  readonly home: Resource<HomeRows>;
}): JSX.Element | null {
  const { kind, home } = props;
  if (home.state !== "loaded") {
    return null; // the lists below say when the server cannot be reached
  }
  return <ContinueWatchingView kind={kind} rows={home.value[kind] ?? []} />;
}
