// SPDX-License-Identifier: MPL-2.0

/**
 * The bar while nothing plays (D752; the revamp's slice 2): the last thing its person played, where
 * they stopped and Play, then the chips (now-playing-chips.tsx). In the first page's code, as every
 * page but a television's draws it; the playing form's code loads once something is on
 * (now-playing-code.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useRowNamer, type ContinueWatchingRow } from "./continue-watching.tsx";
import { clockText } from "./date-time-text.ts";
import { coversBottomAttribute } from "./focus-engine.ts";
import type { HomeRows } from "./home-read.ts";
import { Link } from "./link.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { NowPlayingChips } from "./now-playing-chips.tsx";
import { PlayIcon } from "./player-icons.tsx";
import { Poster } from "./poster.tsx";
import { fromTheStart, resumes, type Route } from "./router.ts";
import { useSessionOutput } from "./session-store.ts";
import { useCompany } from "./together-membership.ts";
import { useHeldAnswer } from "./use-resource.ts";

/** The bar's form: a wide bar beside the rail, or a phone's two rows over its tabs. */
export type BarForm = Exclude<NavigationForm, "television">;

/** The bar's class in its form: the phone's is its film row over its chip row. */
export function barClassOf(form: BarForm, isIdle: boolean): string {
  const classes = ["now-playing"];
  if (isIdle) {
    classes.push("now-playing--idle");
  }
  if (form === "tabs") {
    classes.push("now-playing--phone");
  }
  return classes.join(" ");
}

/**
 * What the bar's element carries in both its forms: it stands fixed over the page's foot, and a
 * control focused under it is scrolled clear of it (coversBottomAttribute), so the page's last
 * controls never sit behind it, level with its chips: Down from the last of them reaches the chips,
 * and Right at a row's end there stays in the row.
 */
export const barCoversThePagesFoot: Readonly<Record<typeof coversBottomAttribute, "">> = {
  [coversBottomAttribute]: "",
};

/**
 * The idle bar: its film row, the last played where hasLastPlayed (none on the Play page, whose film
 * it is, nor for a guest by link, who has no history to read), and its chips.
 */
export function IdleBar(props: {
  readonly form: BarForm;
  readonly hasLastPlayed: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const isGuest = useCompany().kind === "guest";
  return (
    <section
      className={barClassOf(props.form, true)}
      aria-label={t("nowPlaying.bar")}
      {...barCoversThePagesFoot}
    >
      <div className="now-playing__film-row">
        {props.hasLastPlayed && !isGuest ? <LastPlayed /> : null}
      </div>
      <div className="now-playing__chip-row">
        <NowPlayingChips isCompact={props.form === "tabs"} />
      </div>
    </section>
  );
}

/**
 * The film last played, at any place (D763: just started, partway or finished), from Home's read as
 * the tab holds it (useHeldAnswer: the bar reads nothing of its own on any page; leaving a film reads
 * Home again, play-video.ts), its poster, name and where its person stopped, a press to its Play page;
 * and Play (PlayWords), which starts where the title page's would. Nothing before a page has read
 * Home, nor with nothing played or the film unreadable now: the chips stand alone.
 */
function LastPlayed(): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const home = useHeldAnswer<HomeRows>("home");
  const nameOf = useRowNamer();
  const row = home?.lastPlayed;
  if (row === undefined || row.unavailable !== undefined) {
    return null;
  }
  const to = playRouteOf(row);
  return (
    <>
      <Link to={to} className="now-playing__open">
        <span className="now-playing__thumb">
          <Poster sourceSha256={row.posterSha256} isTile />
        </span>
        <span className="now-playing__words">
          <span className="now-playing__title">{nameOf(row)}</span>
          {row.durationMs > 0 ? (
            <span className="now-playing__state">
              {t("nowPlaying.place", {
                at: clockText(Math.min(row.positionMs, row.durationMs), i18n.language),
                length: clockText(row.durationMs, i18n.language),
              })}
            </span>
          ) : null}
        </span>
      </Link>
      <PlayWords row={row} />
    </>
  );
}

/** The Play page of row's film, from where its person stopped. */
function playRouteOf(row: ContinueWatchingRow): Extract<Route, { screen: "play" }> {
  return { screen: "play", fileId: row.fileId, itemId: row.id, start: resumes };
}

/**
 * Play, by what is on, as the title page's Play says it (play-button.tsx): Play for everyone, from
 * the start, while this tab hosts a session; Play on ‹screen› with a screen picked and nothing on it
 * (R31), whose Play page sends the film there; else Play, from where its person stopped.
 */
function PlayWords(props: { readonly row: ContinueWatchingRow }): JSX.Element {
  const { t } = useTranslation();
  const { where } = useSessionOutput();
  const isHosting = useCompany().kind === "hosting";
  const screen = where.kind === "another" && !where.isOver ? where.cast.receiverName : undefined;
  const to = playRouteOf(props.row);
  const words = ((): string => {
    if (isHosting) {
      return t("nowPlaying.playForEveryone");
    }
    return screen === undefined ? t("nowPlaying.play") : t("nowPlaying.playOn", { screen });
  })();
  return (
    <Link to={isHosting ? { ...to, start: fromTheStart } : to} className="now-playing__play">
      <PlayIcon className="now-playing__play-icon" />
      {words}
    </Link>
  );
}
