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

import type { CastSending } from "@orpheum/sdk/live-connection";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { OpenedAsContext, useAroundFile } from "./around-file.ts";
import { useNotesTheBarPlays } from "./bar-plays.ts";
import { browserStorage, tabStorage } from "./browser-storage.ts";
import type { CastFilm } from "./cast.ts";
import { barControlsOf } from "./control-set.ts";
import { useControlSet } from "./control-set-here.ts";
import { Link } from "./link.tsx";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { CloseButton } from "./now-playing-close.tsx";
import {
  barClassOf,
  barCoversThePagesFoot,
  IdleBar,
  TimesLine,
  type BarForm,
} from "./now-playing-idle.tsx";
import {
  useCastPlaying,
  useGuestPlaying,
  useHostPlaying,
  usePictureInPicturePlaying,
  type Playing,
} from "./now-playing-read.tsx";
import { useLive } from "./page-live.ts";
import {
  keptMovesOf,
  playKeptInItsWindow,
  useKeptInPictureInPicture,
  type KeptInPictureInPicture,
} from "./picture-in-picture-kept.ts";
import { PlayerControls } from "./player-controls.tsx";
import { Poster } from "./poster.tsx";
import { resumes, startAtOrResume, type Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import { useMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";
import { SessionTalk } from "./together-voice.tsx";

/** The bar's form, and whether its idle form may show the last thing played (now-playing.tsx). */
interface BarPlace {
  readonly form: BarForm;
  readonly hasLastPlayed: boolean;
}

/**
 * What plays, for the frame: the cast's bar while a receiver has taken one, else the bar of the
 * session this tab hosts, else of the one its person joined as a guest, else of the film playing
 * alone here in picture-in-picture (R41).
 */
export function NowPlaying(props: BarPlace): JSX.Element {
  const { sending } = useLive();
  const cast = sending?.isAccepted === true ? sending : undefined;
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  const inPictureInPicture = useKeptInPictureInPicture();
  return barOf({ cast, hosting, viewing, inPictureInPicture, place: props });
}

/** The bar of what is on, the cast's first: its remote works the session too (D364 §11). */
function barOf(on: {
  readonly cast: CastSending | undefined;
  readonly hosting: Membership | undefined;
  readonly viewing: Membership | undefined;
  readonly inPictureInPicture: KeptInPictureInPicture | undefined;
  readonly place: BarPlace;
}): JSX.Element {
  const { cast, hosting, viewing, inPictureInPicture, place } = on;
  if (cast !== undefined) {
    return (
      <CastBar key={cast.castId} sent={cast} hosting={hosting} viewing={viewing} place={place} />
    );
  }
  if (hosting !== undefined) {
    return <HostBar membership={hosting} place={place} />;
  }
  if (viewing !== undefined) {
    return <GuestBar membership={viewing} place={place} />;
  }
  return inPictureInPicture === undefined ? (
    <IdleBar {...place} />
  ) : (
    <PictureInPictureBar kept={inPictureInPicture} place={place} />
  );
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
  return <Bar playing={useGuestPlaying(props.membership)} place={props.place} />;
}

/**
 * The bar of the film kept in picture-in-picture, what plays around it read as its Play page reads
 * it, as the title it was opened from (OpenedAsContext).
 */
function PictureInPictureBar(props: {
  readonly kept: KeptInPictureInPicture;
  readonly place: BarPlace;
}): JSX.Element {
  return (
    <OpenedAsContext value={props.kept.route.itemId}>
      <KeptsBar kept={props.kept} place={props.place} />
    </OpenedAsContext>
  );
}

/**
 * The kept film's bar: its ▶ plays it in its window, opening the window again once it was closed, or
 * shows its Play page where none can open (playKeptInItsWindow, D766 §2); its ⏮ and ⏭, an episode's,
 * play the one before or after it in that window, the page staying (keptMovesOf, D772 §1).
 */
function KeptsBar(props: {
  readonly kept: KeptInPictureInPicture;
  readonly place: BarPlace;
}): JSX.Element {
  const { kept } = props;
  const { navigation } = useServices();
  const playing = usePictureInPicturePlaying(kept);
  const around = useAroundFile(kept.route.fileId, true);
  const { source } = playing;
  const inItsWindow: Playing = {
    ...playing,
    source: {
      ...source,
      playOrPause: () => {
        playKeptInItsWindow(kept, source.playOrPause, navigation);
      },
    },
    moves: keptMovesOf(kept, around, navigation),
  };
  return <Bar playing={inItsWindow} place={props.place} />;
}

/**
 * The bar, four parts in one order whatever plays (D766 §B1): ×, what plays, the transport, then
 * Talk while in a session and the pill. On a computer one row, the transport centred on the window
 * (B2); on a phone two, ×, the poster and the title over the transport, Talk and the pill (B3)
 * (now-playing.css). On its film's Play page, Talk and the pill alone (useIsOnThePlayerOf). The idle
 * bar while nothing plays: a receiver ready with nothing on it, or a session before its first film,
 * Talk beside its pill.
 */
function Bar(props: { readonly playing: Playing; readonly place: BarPlace }): JSX.Element {
  const { t } = useTranslation();
  const { playing, place } = props;
  const isOnItsPlayer = useIsOnThePlayerOf(playing.fileId);
  useNotesTheBarPlays(playing.fileId, playing.source);
  // Talk the whole session, its first film not yet on too (the owner, 2026-12-20).
  const talk = playing.together === undefined ? null : <SessionTalk isOverVideo={false} isBare />;
  if (playing.fileId === 0) {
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
        className={barClassOf(place.form, "pill")}
        aria-label={t("nowPlaying.bar")}
        {...barCoversThePagesFoot}
      >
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
        {isPhone ? null : <CloseButton playing={playing} />}
        <Opener playing={playing} />
        {isPhone ? <CloseButton playing={playing} /> : null}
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
 * Whether the page is the Play page of fileId, the film the bar plays, here or on a cast's receiver
 * through its remote. There the player's controls are the bar expanded (R40): its own transport,
 * timeline and menus, so the bar draws Talk and its pill alone, and the page has one transport, not
 * the player's and the bar's (the revamp's final measurement, 2026-12-20; D766, Unchanged).
 */
function useIsOnThePlayerOf(fileId: number): boolean {
  const route = useRoute();
  return route.screen === "play" && route.fileId === fileId;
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
    <PlayerControls
      source={source}
      controls={barControlsOf(shown)}
      moves={moves}
      isOverlayRow={!props.isPhone}
    />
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
      value={Math.min(source.atMs, source.durationMs)}
    />
  );
}

/**
 * What plays, one press (D766 §B4): the poster, the title and under it where it stands, its length
 * and when it ends, a link to its player, or its remote while cast (D752 §9's Open player and Open
 * remote), its own Play page's address where it has one (Playing's returnTo).
 */
function Opener(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const to: Route = playing.returnTo ?? { screen: "play", fileId: playing.fileId, start: resumes };
  const { source } = playing;
  return (
    <Link
      to={to}
      className="now-playing__open"
      label={t(playing.cast === undefined ? "nowPlaying.toVideo" : "nowPlaying.toRemote")}
    >
      <span className="now-playing__thumb">
        <Poster sourceSha256={playing.posterSha256} isTile />
      </span>
      <span className="now-playing__words">
        <span className="now-playing__title">{playing.title}</span>
        {source.durationMs > 0 ? (
          <TimesLine atMs={source.atMs} durationMs={source.durationMs} />
        ) : null}
      </span>
    </Link>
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
        start: startAtOrResume(source.isReady ? source.atMs : undefined),
        isPaused: source.isPaused,
      };
}
