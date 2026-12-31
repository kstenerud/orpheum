// SPDX-License-Identifier: MPL-2.0

/**
 * The bar of what plays, playing (D722 §6, D752; the revamp's slice 2): the film a cast this device
 * sends plays on its receiver, or the film of the Watch Together session it is in. Read from the same
 * state as the Play page's remote (castee-session.tsx, remote-source.ts), so a press here is a press
 * there. Its code loads once a cast or a session is on (now-playing-code.tsx); with nothing playing
 * in either it is the idle bar (now-playing-idle.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { CastSending } from "@orpheum/sdk/live-messages";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useNotesTheBarPlays } from "./bar-plays.ts";
import { tabStorage } from "./browser-storage.ts";
import type { CastFilm } from "./cast.ts";
import { useControlSet } from "./control-set-here.ts";
import { Link } from "./link.tsx";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { CloseButton } from "./now-playing-close.tsx";
import {
  barClassOf,
  barCoversThePagesFoot,
  FilmLine,
  IdleBar,
  TimesLine,
  type BarForm,
} from "./now-playing-idle.tsx";
import {
  useCastPlaying,
  useGuestPlaying,
  useHostPlaying,
  type Playing,
} from "./now-playing-read.ts";
import { useLive } from "./page-live.ts";
import { useOpenPlayWayBack, usePlayWayBack } from "./play-way-back.ts";
import { BackArrow } from "./player-back.tsx";
import { PlayerControls } from "./player-controls.tsx";
import { resumes, startAtOrResume, type Route } from "./router.ts";
import { useGuestsLeaving } from "./together-guest-held-hooks.ts";
import type { GuestLeaving } from "./together-leaving.ts";
import { useMembership, useViewerMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";
import { SessionTalk } from "./together-voice.tsx";
import { useIsOnAPlayPage, useIsOnThePlayerOf } from "./now-playing-bar-hooks.ts";

/** The bar's form, and whether its idle form may show this device's film (now-playing.tsx). */
interface BarPlace {
  readonly form: BarForm;
  readonly hasFilm: boolean;
}

/**
 * What plays, for the frame: the cast's bar while a receiver has taken one, else the bar of the
 * session this tab hosts, else of the one its person joined as a guest; else the idle bar.
 */
export function NowPlaying(props: BarPlace): JSX.Element {
  const { sending } = useLive();
  const cast = sending?.isAccepted === true ? sending : undefined;
  const hosting = useMembership(tabStorage, "host");
  const viewing = useViewerMembership();
  return barOf({ cast, hosting, viewing, place: props });
}

/** The bar of what is on, the cast's first: its remote works the session too (D364 §11). */
function barOf(on: {
  readonly cast: CastSending | undefined;
  readonly hosting: Membership | undefined;
  readonly viewing: Membership | undefined;
  readonly place: BarPlace;
}): JSX.Element {
  const { cast, hosting, viewing, place } = on;
  if (cast !== undefined) {
    // A guest casting the group's film is held as one watching it here is: their way back asks, then
    // leaves the session (P17, D800), never a plain ‹ Home (the owner, staging, 2026-12-22).
    return hosting === undefined && viewing !== undefined ? (
      <GuestCastBar key={cast.castId} sent={cast} membership={viewing} place={place} />
    ) : (
      <CastBar key={cast.castId} sent={cast} hosting={hosting} viewing={viewing} place={place} />
    );
  }
  if (hosting !== undefined) {
    return <HostBar membership={hosting} place={place} />;
  }
  if (viewing !== undefined) {
    return <GuestBar membership={viewing} place={place} />;
  }
  return <IdleBar {...place} />;
}

function CastBar(props: {
  readonly sent: CastSending;
  readonly hosting: Membership | undefined;
  readonly viewing: Membership | undefined;
  readonly place: BarPlace;
}): JSX.Element {
  return (
    <Bar playing={useCastPlaying(props.sent, props.hosting, props.viewing)} place={props.place} />
  );
}

function GuestCastBar(props: {
  readonly sent: CastSending;
  readonly membership: Membership;
  readonly place: BarPlace;
}): JSX.Element {
  const leaving = useGuestsLeaving(props.membership);
  return (
    <Bar
      playing={useCastPlaying(props.sent, undefined, props.membership)}
      place={props.place}
      leaving={leaving}
    />
  );
}

function HostBar(props: {
  readonly membership: Membership;
  readonly place: BarPlace;
}): JSX.Element {
  return <Bar playing={useHostPlaying(props.membership)} place={props.place} />;
}

function GuestBar(props: {
  readonly membership: Membership;
  readonly place: BarPlace;
}): JSX.Element {
  const leaving = useGuestsLeaving(props.membership);
  return <Bar playing={useGuestPlaying(props.membership)} place={props.place} leaving={leaving} />;
}

/**
 * The bar, four parts in one order whatever plays (D766 §B1): ×, what plays, the transport, then
 * Talk while in a session and the pill. On a computer one row, the transport centred on the window
 * (B2); on a phone two, ×, the poster and the title over the transport, Talk and the pill (B3)
 * (now-playing.css); on a television the computer's, inside its safe margins, its controls in the
 * arrows as any (D777 §1, §2), and Talk only where it has a microphone (SessionTalk, D777 §3). On its
 * film's Play page, Talk and the pill alone (useIsOnThePlayerOf). The idle bar while nothing plays: a receiver ready with nothing on it, or a session before its first film,
 * Talk beside its pill.
 */
function Bar(props: {
  readonly playing: Playing;
  readonly place: BarPlace;
  /** A guest's: their ‹ on the Play page asks, then leaves the session (P17). */
  readonly leaving?: GuestLeaving | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { playing, place } = props;
  // A guest's bar is always the way back's: they are held on the Play page of the group's film,
  // which they leave only by its ‹, asked first, and have no × (P16, D787 §7).
  const isOnItsPlayer = useIsOnThePlayerOf(playing.fileId) || props.leaving !== undefined;
  // On another film's Play page the bar draws no ×, and that page's way back where it has handed one
  // (D787 §4): the page's ‹ is its one way out (the owner, 2026-12-31).
  const isOnAPlayPage = useIsOnAPlayPage();
  const isAnotherPlayersWayBack = useOpenPlayWayBack() !== undefined && isOnAPlayPage;
  useNotesTheBarPlays(playing.fileId, playing.source);
  // Talk the whole session, its first film not yet on too (the owner, 2026-12-20).
  const talk = playing.together === undefined ? null : <SessionTalk isOverVideo={false} isBare />;
  if (playing.fileId === 0 || (isAnotherPlayersWayBack && !isOnItsPlayer)) {
    return <IdleBar {...place} talk={talk} />;
  }
  const isPhone = place.form === "tabs";
  const end = (
    <div className="now-playing__end">
      {talk}
      <NowPlayingPill isCompact={isPhone} film={hostsFilmOf(playing)} />
    </div>
  );
  if (isOnItsPlayer) {
    return (
      <section
        className={barClassOf(place.form, "lastPlayed")}
        aria-label={t("nowPlaying.bar")}
        {...barCoversThePagesFoot}
      >
        <div className="now-playing__film-row">
          <WayBack playing={playing} leaving={props.leaving} />
        </div>
        <div className="now-playing__control-row">{end}</div>
      </section>
    );
  }
  return (
    <section
      className={barClassOf(place.form, "playing")}
      aria-label={t("nowPlaying.bar")}
      {...barCoversThePagesFoot}
    >
      <Progress playing={playing} />
      <div className="now-playing__film-row">
        {isOnAPlayPage ? null : <CloseButton playing={playing} />}
        <Opener playing={playing} />
      </div>
      <div className="now-playing__control-row">
        <div className="now-playing__transport">
          <Transport playing={playing} isPhone={isPhone} />
        </div>
        {end}
      </div>
    </section>
  );
}

/**
 * On its film's Play page, the way back where × stands elsewhere (P1–P3): ‹ up to the page's parent
 * (usePlayWayBack), as ← did; poster, title and where it stands, the title's page (D789).
 */
function WayBack(props: {
  readonly playing: Playing;
  readonly leaving: GuestLeaving | undefined;
}): JSX.Element {
  const { playing } = props;
  const { source } = playing;
  const wayBack = usePlayWayBack(playing.fileId);
  return (
    <BackArrow
      parent={wayBack?.parent}
      info={wayBack?.info}
      leaving={props.leaving}
      film={{
        posterSha256: playing.posterSha256,
        stillSha256: playing.stillSha256,
        title: playing.title,
        line:
          source.durationMs > 0 ? (
            <TimesLine positionMs={source.positionMs} durationMs={source.durationMs} />
          ) : undefined,
      }}
    />
  );
}

/**
 * The transport, the control set's for the bar (useControlSet, R90): ⏮, play or pause and ⏭ for an
 * episode, each where there is one, play or pause alone for a film (D766 §B6); those this person may
 * use, none for a guest given no control (R24, B8).
 */
function Transport(props: { readonly playing: Playing; readonly isPhone: boolean }): JSX.Element {
  const { source, moves } = props.playing;
  const shown = useControlSet({
    source,
    isTv: false,
    moves,
    form: props.isPhone ? "phoneBar" : "desktopBar",
  });
  return (
    <PlayerControls source={source} controls={shown} moves={moves} isOverlayRow={!props.isPhone} />
  );
}

/** How far along it is, a thin line on the bar's edge; none while its length is unknown. */
function Progress(props: { readonly playing: Playing }): JSX.Element | null {
  const { source } = props.playing;
  if (source.durationMs <= 0) {
    return null;
  }
  return (
    <progress
      className="now-playing__progress"
      aria-hidden="true"
      max={source.durationMs}
      value={Math.min(source.positionMs, source.durationMs)}
    />
  );
}

/**
 * What plays, one press (D766 §B4): the poster, the title and under it where it stands, its length
 * and when it ends, a link to its player, or its remote while cast (D752 §9's Open player and Open
 * remote).
 */
function Opener(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const to: Route = { screen: "play", fileId: playing.fileId, start: resumes };
  return (
    <Link
      to={to}
      className="now-playing__open"
      label={t(playing.cast === undefined ? "nowPlaying.toVideo" : "nowPlaying.toRemote")}
    >
      <WhatPlays playing={playing} />
    </Link>
  );
}

/** What plays, as the bar says it: the poster, the title and under it where it stands. */
function WhatPlays(props: { readonly playing: Playing }): JSX.Element {
  const { playing } = props;
  const { source } = playing;
  return (
    <FilmLine
      posterSha256={playing.posterSha256}
      stillSha256={playing.stillSha256}
      title={playing.title}
      positionMs={source.positionMs}
      durationMs={source.durationMs}
    />
  );
}

/**
 * The film a cast started from the output chip moves, from where it stands: the session's this tab
 * hosts; none for a guest, whose cast follows the group with no film of its own (D371 §4), nor for a
 * cast, which plays already.
 */
function hostsFilmOf(playing: Playing): CastFilm | undefined {
  const { source, together } = playing;
  return together?.isHost !== true
    ? undefined
    : {
        fileId: playing.fileId,
        start: startAtOrResume(source.isReady ? source.positionMs : undefined),
        isPaused: source.isPaused,
      };
}
