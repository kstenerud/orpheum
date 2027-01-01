// SPDX-License-Identifier: MPL-2.0

/**
 * The bar while nothing plays (D752, D766): the pill alone (now-playing-chips.tsx), on a television
 * the same (D777 §2), no film this device played alone (D913 §1). In the first page's code, as every
 * page draws it; the playing form's code loads once something is on (now-playing-code.tsx). The film
 * as the playing bar draws it (FilmLine, TimesLine) is here, where both forms reach it.
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { useEndsAt } from "./ends-at.ts";
import { coversBottomAttribute } from "./focus-engine.ts";
import type { NavigationForm } from "./navigation-places.ts";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { Poster } from "./poster.tsx";

/**
 * The bar's form: a wide bar beside the rail, a phone's two rows over its tabs, or a television's,
 * the computer's inside its safe margins (D777 §2).
 */
export type BarForm = NavigationForm;

/**
 * What the bar shows: something playing, a guest's way back to the group's film, with no progress and
 * no × (D787 §7), or the pill alone, a 48 px row (D766 §B13).
 */
export type BarState = "playing" | "wayBack" | "pill";

/** The bar's class of each state, written whole so a stylesheet's rule finds its code. */
const stateClasses: Readonly<Record<BarState, string>> = {
  playing: "now-playing--playing",
  wayBack: "now-playing--wayBack",
  pill: "now-playing--pill",
};

/** The bar's class of each form, written whole so a stylesheet's rule finds its code. */
const formClasses: Readonly<Record<BarForm, string | undefined>> = {
  rail: undefined,
  tabs: "now-playing--phone",
  television: "now-playing--television",
};

/** The bar's class in its state and form: the phone's is two rows, the television's in its margins. */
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
 * What the bar's element carries in each of its forms, a computer's, a phone's and a television's:
 * it stands fixed over the page's foot, and a control focused under it is scrolled clear of it
 * (coversBottomAttribute), so the page's last controls never sit behind it; its controls are the
 * page's in the arrows, Down from the last of them reaching the bar's control nearest below
 * (focus-navigation.ts's levelOnThePage; D775 §1, D777 §1), and Right at a row's end there stays in
 * the row.
 */
export const barCoversThePagesFoot: Readonly<Record<typeof coversBottomAttribute, "">> = {
  [coversBottomAttribute]: "",
};

/**
 * The idle bar, while this device sends no cast a receiver has taken and is in no Watch Together
 * session: the pill alone (B13), on a television too (D777 §2), no film of any page's. A film this
 * device played alone has no use there, where nothing of it is on to get back to (D913 §1, amending
 * D787 §1). Talk, given in a session before its first film, stands before the pill: it is there the
 * whole session, not only while a film plays (the owner, 2026-12-20).
 */
export function IdleBar(props: {
  readonly form: BarForm;
  /** Talk, in a session (now-playing-bar.tsx); this code loads none of the session's own. */
  readonly talk?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <section
      className={barClassOf(props.form, "pill")}
      aria-label={t("nowPlaying.bar")}
      {...barCoversThePagesFoot}
    >
      <div className="now-playing__control-row">
        <div className="now-playing__end">
          {props.talk}
          <NowPlayingPill isCompact={props.form === "tabs"} />
        </div>
      </div>
    </section>
  );
}

/**
 * A film as the bar draws it (D766 §B4): its poster, its title and under it where it stands, its
 * length and when it ends, the length where it is known; the bar's and the sheet's Playing rows'
 * one drawing (D872 §1).
 */
export function FilmLine(props: {
  readonly posterSha256?: string | undefined;
  readonly stillSha256?: string | undefined;
  readonly title: string;
  readonly positionMs: number;
  /** 0 where not known: no times then. */
  readonly durationMs: number;
}): JSX.Element {
  return (
    <>
      <span className="now-playing__thumb">
        <Poster sourceSha256={props.posterSha256} stillSha256={props.stillSha256} isTile />
      </span>
      <span className="now-playing__words">
        <span className="now-playing__title">{props.title}</span>
        {props.durationMs > 0 ? (
          <TimesLine positionMs={props.positionMs} durationMs={props.durationMs} />
        ) : null}
      </span>
    </>
  );
}

/**
 * Where it stands, its length and when it ends if it plays on from there (D766 §B4): "18:02 / 44:10
 * · Ends 21:40", Ends moving on with the clock while it stands still (useEndsAt).
 */
export function TimesLine(props: {
  readonly positionMs: number;
  readonly durationMs: number;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const at = Math.min(props.positionMs, props.durationMs);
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
