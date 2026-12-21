// SPDX-License-Identifier: MPL-2.0

/**
 * The bar while nothing plays (D752, D766): ×, the last thing its person played, where they stopped,
 * ▶, then the pill (now-playing-chips.tsx); the pill alone with nothing to show, and on a television
 * (D774 §1), whose bar shows what plays and the pill alone. In the first page's code, as every page
 * draws it; the playing form's code loads once something is on (now-playing-code.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useRowNamer, type ContinueWatchingRow } from "./continue-watching.tsx";
import { clockText } from "./date-time-text.ts";
import { useEndsAt } from "./ends-at.ts";
import { coversBottomAttribute } from "./focus-engine.ts";
import { useHideLastPlayed, useHomeForTheBar } from "./home-read.ts";
import { Link } from "./link.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { IconButton } from "./icon-button.tsx";
import { CloseIcon, PlayIcon } from "./player-icons.tsx";
import { Poster } from "./poster.tsx";
import { resumes, type Route } from "./router.ts";
import { useCompany } from "./together-membership.ts";

/**
 * The bar's form: a wide bar beside the rail, a phone's two rows over its tabs, or a television's
 * slim bar inside its safe margins (D774 §1).
 */
export type BarForm = NavigationForm;

/**
 * What the bar shows: something playing, the last thing played (the idle bar), or the pill alone, a
 * 48 px row (D766 §B13).
 */
export type BarState = "playing" | "lastPlayed" | "pill";

/** The bar's class of each state, written whole so a stylesheet's rule finds its code. */
const stateClasses: Readonly<Record<BarState, string>> = {
  playing: "now-playing--playing",
  lastPlayed: "now-playing--lastPlayed",
  pill: "now-playing--pill",
};

/** The bar's class of each form, written whole so a stylesheet's rule finds its code. */
const formClasses: Readonly<Record<BarForm, string | undefined>> = {
  rail: undefined,
  tabs: "now-playing--phone",
  television: "now-playing--television",
};

/** The bar's class in its state and form: the phone's is two rows, the television's slim. */
export function barClassOf(form: BarForm, state: BarState): string {
  const classes = ["now-playing", stateClasses[state]];
  if (state !== "playing") {
    classes.push("now-playing--idle");
  }
  const formClass = formClasses[form];
  if (formClass !== undefined) {
    classes.push(formClass);
  }
  return classes.join(" ");
}

/**
 * Whether the bar's pill is out of the page's arrows: on a television, where Down in a list of
 * posters only ever moves among them, and the bar is reached from the navigation panel (D774 §1).
 */
export function isPillOutOfArrows(form: BarForm): boolean {
  return form === "television";
}

/**
 * What the bar's element carries in both its forms: it stands fixed over the page's foot, and a
 * control focused under it is scrolled clear of it (coversBottomAttribute), so the page's last
 * controls never sit behind it, level with its pill: Down from the last of them reaches the pill,
 * and Right at a row's end there stays in the row.
 */
export const barCoversThePagesFoot: Readonly<Record<typeof coversBottomAttribute, "">> = {
  [coversBottomAttribute]: "",
};

/**
 * The idle bar: the last played where hasLastPlayed (none on the Play page, whose film it is, nor for
 * a guest by link, who has no history to read) and its person has not hidden it, in the bar's four
 * parts (D766 §B1); else the pill alone (B13), as on a television, whose bar shows what plays and the
 * pill, with nothing playing the pill (D774 §1). Talk, given in a session before its first film, stands
 * before the pill in either: it is there the whole session, not only while a film plays (the owner,
 * 2026-12-20).
 */
export function IdleBar(props: {
  readonly form: BarForm;
  readonly hasLastPlayed: boolean;
  /** Talk, in a session (now-playing-bar.tsx); this code loads none of the session's own. */
  readonly talk?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const isGuest = useCompany().kind === "guest";
  const isWanted = props.hasLastPlayed && !isGuest && props.form !== "television";
  const row = useHomeForTheBar(isWanted)?.lastPlayed;
  const shown = isWanted && row !== undefined && row.unavailable === undefined ? row : undefined;
  const isPhone = props.form === "tabs";
  const pill = (
    <div className="now-playing__end">
      {props.talk}
      <NowPlayingPill isCompact={isPhone} isOutOfArrows={isPillOutOfArrows(props.form)} />
    </div>
  );
  if (shown === undefined) {
    return (
      <section
        className={barClassOf(props.form, "pill")}
        aria-label={t("nowPlaying.bar")}
        {...barCoversThePagesFoot}
      >
        <div className="now-playing__control-row">{pill}</div>
      </section>
    );
  }
  return (
    <section
      className={barClassOf(props.form, "lastPlayed")}
      aria-label={t("nowPlaying.bar")}
      {...barCoversThePagesFoot}
    >
      <div className="now-playing__film-row">
        {isPhone ? null : <HideButton />}
        <LastPlayed row={shown} />
        {isPhone ? <HideButton /> : null}
      </div>
      <div className="now-playing__control-row">
        <div className="now-playing__transport">
          <PlayLastPlayed row={shown} />
        </div>
        {pill}
      </div>
    </section>
  );
}

/** The idle bar's ×: its last thing played hidden, on every device of the person's (B13). */
function HideButton(): JSX.Element {
  const { t } = useTranslation();
  const { isBusy, hide } = useHideLastPlayed();
  return (
    <IconButton
      size="bar"
      label={t("nowPlaying.close")}
      icon={<CloseIcon />}
      isDisabled={isBusy}
      onClick={hide}
    />
  );
}

/**
 * The film last played, at any place (D763: just started, partway or finished), from Home's read as
 * the tab holds it, read by the bar where the tab holds none (useHomeForTheBar); leaving a film reads
 * Home again (play-video.ts): its poster, name, where its person stopped and when it would end, one
 * press to its Play page (D766 §B4).
 */
function LastPlayed(props: { readonly row: ContinueWatchingRow }): JSX.Element {
  const nameOf = useRowNamer();
  const { row } = props;
  return (
    <Link to={playRouteOf(row)} className="now-playing__open">
      <span className="now-playing__thumb">
        <Poster sourceSha256={row.posterSha256} isTile />
      </span>
      <span className="now-playing__words">
        <span className="now-playing__title">{nameOf(row)}</span>
        {row.durationMs > 0 ? (
          <TimesLine atMs={row.positionMs} durationMs={row.durationMs} />
        ) : null}
      </span>
    </Link>
  );
}

/**
 * The idle bar's transport, ▶ alone, an icon with no words (D766 §B5): the last thing played from
 * where its person stopped, on its Play page, playing, in every browser: no window over the page
 * until picture-in-picture is redesigned (D773 §1).
 */
function PlayLastPlayed(props: { readonly row: ContinueWatchingRow }): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link to={playRouteOf(props.row)} className="now-playing__play" label={t("nowPlaying.play")}>
      <PlayIcon className="now-playing__play-icon" />
    </Link>
  );
}

/**
 * Where it stands, its length and when it ends if it plays on from there (D766 §B4): "18:02 / 44:10
 * · Ends 21:40", Ends moving on with the clock while it stands still (useEndsAt).
 */
export function TimesLine(props: {
  readonly atMs: number;
  readonly durationMs: number;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const at = Math.min(props.atMs, props.durationMs);
  const ends = useEndsAt(props.durationMs - at, i18n.language);
  const place = t("nowPlaying.place", {
    at: clockText(at, i18n.language),
    length: clockText(props.durationMs, i18n.language),
  });
  return (
    <span className="now-playing__state">
      {ends === undefined ? place : `${place} · ${t("nowPlaying.endsAt", { time: ends })}`}
    </span>
  );
}

/** The Play page of row's film, from where its person stopped. */
function playRouteOf(row: ContinueWatchingRow): Extract<Route, { screen: "play" }> {
  return { screen: "play", fileId: row.fileId, itemId: row.id, start: resumes };
}
