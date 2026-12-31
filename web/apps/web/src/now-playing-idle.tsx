// SPDX-License-Identifier: MPL-2.0

/**
 * The bar while nothing plays (D752, D766): ×, the film this device played (D787 §1), where it
 * stopped, ▶, then the pill (now-playing-chips.tsx); on a Play page the page's way back (P1–P3);
 * the pill alone with nothing to show; on a television the same (D777 §2). In the first page's code,
 * as every page draws it; the playing form's code loads once something is on (now-playing-code.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { emptyDeviceFilm, type DeviceFilm } from "./device-film.ts";
import { useEndsAt } from "./ends-at.ts";
import { coversBottomAttribute } from "./focus-engine.ts";
import { Link } from "./link.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { useIsOnAPlayPage } from "./now-playing-bar-hooks.ts";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import {
  resumeOf,
  usePageWayBack,
  useShownDeviceFilm,
  useTitleName,
  useVideoTimes,
  type ShownDeviceFilm,
  type ShownPageWayBack,
} from "./now-playing-device-film.ts";
import { IconButton } from "./icon-button.tsx";
import { BackArrow } from "./player-back.tsx";
import { CloseIcon, PlayIcon } from "./player-icons.tsx";
import { Poster } from "./poster.tsx";
import { resumes, type Route } from "./router.ts";
import { useCompany } from "./together-membership.ts";

/**
 * The bar's form: a wide bar beside the rail, a phone's two rows over its tabs, or a television's,
 * the computer's inside its safe margins (D777 §2).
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
 * The idle bar: the film this device played where hasFilm (none for a guest by link, who has no
 * history to read; D787 §1), in the bar's four parts (D766 §B1), on a television too (D777 §2); on
 * a Play page its way back and the pill (P1–P3), whatever the server says of the film, and never
 * this device's film with its ×, which would leave the Play page as it was; else the pill alone
 * (B13). Talk, given in a session before its first film, stands before the pill in either: it is
 * there the whole session, not only while a film plays (the owner, 2026-12-20).
 */
export function IdleBar(props: {
  readonly form: BarForm;
  readonly hasFilm: boolean;
  /** Talk, in a session (now-playing-bar.tsx); this code loads none of the session's own. */
  readonly talk?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const isGuest = useCompany().kind === "guest";
  const isWanted = props.hasFilm && !isGuest;
  // On a Play page the device's film, with its ×, is not drawn: the page's way back stands there,
  // or nothing while the page has handed none (D787 §4, §12; the owner, 2026-12-31).
  const isOnAPlayPage = useIsOnAPlayPage();
  const shown = useShownDeviceFilm(isWanted && !isOnAPlayPage);
  const onItsPage = usePageWayBack(isWanted);
  const pill = (
    <div className="now-playing__end">
      {props.talk}
      <NowPlayingPill isCompact={props.form === "tabs"} />
    </div>
  );
  let rows = <div className="now-playing__control-row">{pill}</div>;
  if (onItsPage !== undefined) {
    rows = <PageWayBackRows onItsPage={onItsPage} pill={pill} />;
  } else if (shown !== undefined) {
    rows = <DeviceFilmRows shown={shown} pill={pill} />;
  }
  return (
    <section
      className={barClassOf(
        props.form,
        shown === undefined && onItsPage === undefined ? "pill" : "lastPlayed",
      )}
      aria-label={t("nowPlaying.bar")}
      {...barCoversThePagesFoot}
    >
      {rows}
    </section>
  );
}

/**
 * On a Play page its two rows: the way back where × stands elsewhere (P3), and no transport, the
 * player's above being it (P1).
 */
function PageWayBackRows(props: {
  readonly onItsPage: ShownPageWayBack;
  readonly pill: ReactNode;
}): JSX.Element {
  return (
    <>
      <div className="now-playing__film-row">
        <PageWayBack onItsPage={props.onItsPage} />
      </div>
      <div className="now-playing__control-row">{props.pill}</div>
    </>
  );
}

/** The film's two rows: × first in every form (P11), the film and ▶. */
function DeviceFilmRows(props: {
  readonly shown: ShownDeviceFilm;
  readonly pill: ReactNode;
}): JSX.Element {
  const { shown, pill } = props;
  return (
    <>
      <div className="now-playing__film-row">
        <ForgetButton fileId={shown.film.fileId} />
        <DeviceFilmOpener shown={shown} />
      </div>
      <div className="now-playing__control-row">
        <div className="now-playing__transport">
          <PlayDeviceFilm film={shown.film} />
        </div>
        {pill}
      </div>
    </>
  );
}

/** The idle bar's ×: this device's film out of the bar, on this device alone (D787 §3, §5). */
function ForgetButton(props: { readonly fileId: number }): JSX.Element {
  const { t } = useTranslation();
  return (
    <IconButton
      size="bar"
      label={t("nowPlaying.close")}
      icon={<CloseIcon />}
      onClick={() => {
        emptyDeviceFilm(props.fileId);
      }}
    />
  );
}

/**
 * The film this device played: its poster, name, where the server last heard it stood and when it
 * would end, one press to its Play page (D766 §B4), resuming there.
 */
function DeviceFilmOpener(props: { readonly shown: ShownDeviceFilm }): JSX.Element {
  const nameOf = useTitleName();
  const { film, title } = props.shown;
  const durationMs = title.runtimeMs ?? 0;
  return (
    <Link to={playRouteOf(film)} className="now-playing__open">
      <FilmLine
        posterSha256={title.art.posterSha256}
        stillSha256={title.art.noPosterStillSha256}
        title={nameOf(title)}
        positionMs={resumeOf(title, film.fileId)}
        durationMs={durationMs}
      />
    </Link>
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
 * On a Play page, the way back (P1–P3): ‹ up to the page's parent, as ← did (P2); poster, title and
 * the player's own times, live (P5), the title's page (D789); ‹ alone while the title is unread.
 */
function PageWayBack(props: { readonly onItsPage: ShownPageWayBack }): JSX.Element {
  const nameOf = useTitleName();
  const { wayBack, title } = props.onItsPage;
  const times = useVideoTimes(wayBack.video);
  if (title === undefined) {
    return <BackArrow parent={wayBack.parent} />;
  }
  return (
    <BackArrow
      parent={wayBack.parent}
      info={wayBack.info}
      film={{
        posterSha256: title.art.posterSha256,
        stillSha256: title.art.noPosterStillSha256,
        title: nameOf(title),
        line: times.durationMs > 0 ? <TimesLine {...times} /> : undefined,
      }}
    />
  );
}

/**
 * The idle bar's transport, ▶ alone, an icon with no words (D766 §B5): this device's film from where
 * it stopped, on its Play page, playing, in every browser: no window over the page until
 * picture-in-picture is redesigned (D773 §1).
 */
function PlayDeviceFilm(props: { readonly film: DeviceFilm }): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link to={playRouteOf(props.film)} className="now-playing__play" label={t("nowPlaying.play")}>
      <PlayIcon className="now-playing__play-icon" />
    </Link>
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

/** The Play page of this device's film, from where it stopped. */
function playRouteOf(film: DeviceFilm): Extract<Route, { screen: "play" }> {
  return { screen: "play", fileId: film.fileId, itemId: film.itemId, start: resumes };
}
