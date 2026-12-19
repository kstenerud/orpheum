// SPDX-License-Identifier: MPL-2.0

/**
 * The bar of what plays elsewhere (D722 §6, D740's slice 7): the film a cast this device sends plays
 * on its receiver, or the film of the Watch Together session it is in, on every page but the Play
 * page, which is the player or, casting, the remote the bar opens up into. Read from the same state as
 * the Play page's remote (castee-session.tsx, remote-source.ts), so a press here is a press there. Its
 * code loads once a cast or a session is on (now-playing-code.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { CastSending } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import type { CastFilm } from "./cast.ts";
import { barControlsFor } from "./control-set.ts";
import { clockText } from "./date-time-text.ts";
import { IconButton } from "./icon-button.tsx";
import { CastIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import {
  useCastPlaying,
  useGuestPlaying,
  useHostPlaying,
  type Playing,
  type TogetherPart,
} from "./now-playing-read.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { useLive } from "./page-live.ts";
import { usePageHasAMainButton } from "./page-main-button.ts";
import { chipLetter, PersonChip } from "./person-chip.tsx";
import { PlayerControls } from "./player-controls.tsx";
import { GrownFromOpener } from "./popover.tsx";
import { Poster } from "./poster.tsx";
import { resumes, startAtOrResume, type Route } from "./router.ts";
import { LaterScreen } from "./screen-load.tsx";
import { closeSessionPanel, openSessionPanel, useSessionPanelOpen } from "./session-panel-open.ts";
import { CastDialog } from "./start-dialog-code.tsx";
import { TogetherDialog } from "./together-dialog-code.tsx";
import { useMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";
import { SessionTalk } from "./together-voice.tsx";

/** The bar's form: a wide bar beside the rail, or a phone's card, over its tabs. */
type BarForm = Exclude<NavigationForm, "television">;

/**
 * What plays elsewhere, for the frame: the cast's bar while a receiver has taken one, else the bar
 * of the session this tab hosts, else of the one its person joined as a guest.
 */
export function NowPlaying(props: { readonly form: BarForm }): JSX.Element | null {
  const { sending } = useLive();
  const cast = sending?.isAccepted === true ? sending : undefined;
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  return barOf({ cast, hosting, viewing, form: props.form });
}

/** The bar of what is on, the cast's first: its remote works the session too (D364 §11). */
function barOf(on: {
  readonly cast: CastSending | undefined;
  readonly hosting: Membership | undefined;
  readonly viewing: Membership | undefined;
  readonly form: BarForm;
}): JSX.Element | null {
  const { cast, hosting, viewing, form } = on;
  if (cast !== undefined) {
    return (
      <CastBar key={cast.castId} sent={cast} hosting={hosting} viewing={viewing} form={form} />
    );
  }
  if (hosting !== undefined) {
    return <HostBar membership={hosting} form={form} />;
  }
  return viewing === undefined ? null : <GuestBar membership={viewing} form={form} />;
}

function CastBar(props: {
  readonly sent: CastSending;
  readonly hosting: Membership | undefined;
  readonly viewing: Membership | undefined;
  readonly form: BarForm;
}): JSX.Element {
  return (
    <Bar playing={useCastPlaying(props.sent, props.hosting, props.viewing)} form={props.form} />
  );
}

function HostBar(props: { readonly membership: Membership; readonly form: BarForm }): JSX.Element {
  return <Bar playing={useHostPlaying(props.membership)} form={props.form} />;
}

function GuestBar(props: { readonly membership: Membership; readonly form: BarForm }): JSX.Element {
  return <Bar playing={useGuestPlaying(props.membership)} form={props.form} />;
}

/**
 * What the bar's middle holds, by what plays (D740's slice 7): a video's transport, or nothing in a
 * session where nothing plays yet. Music's, previous, play, next and its own timeline, is designed
 * for (the plan's board of music playing) and not built: there is no music to play yet.
 */
type Medium = "video" | "none";

function mediumOf(playing: Playing): Medium {
  return playing.fileId === 0 ? "none" : "video";
}

/**
 * The bar in its form's shape: a wide bar of three zones, or a phone's card; and the session's panel
 * while it is open, grown out of Session ▴ on a wide window and a sheet on a phone (D740 §1), the
 * panel of slice 6 (together-dialog.tsx), which holds Invite and Leave or End.
 */
function Bar(props: { readonly playing: Playing; readonly form: BarForm }): JSX.Element {
  const { t } = useTranslation();
  const { playing, form } = props;
  const isPanelOpen = useSessionPanelOpen();
  const sessionRef = useRef<HTMLButtonElement>(null);
  const isIdleSession = playing.together !== undefined && playing.fileId === 0;
  return (
    <>
      <section
        className={form === "tabs" ? "now-playing now-playing--compact" : "now-playing"}
        aria-label={t(isIdleSession ? "nowPlaying.sessionBar" : "nowPlaying.bar")}
      >
        {form === "tabs" ? (
          <CompactBar playing={playing} sessionRef={sessionRef} isPanelOpen={isPanelOpen} />
        ) : (
          <WideBar playing={playing} sessionRef={sessionRef} isPanelOpen={isPanelOpen} />
        )}
      </section>
      {isPanelOpen && playing.together !== undefined ? (
        <LaterScreen resetKey="together-dialog">
          <GrownFromOpener
            openerRef={form === "tabs" ? undefined : sessionRef}
            tab={<span>{t("nowPlaying.session")} ▴</span>}
          >
            <TogetherDialog onClose={closeSessionPanel} />
          </GrownFromOpener>
        </LaterScreen>
      ) : null}
    </>
  );
}

/** Where the left zone and the main button go: the Play page of what plays, the remote while cast. */
function playRouteOf(playing: Playing): Route {
  return { screen: "play", fileId: playing.fileId, start: resumes };
}

/**
 * The wide bar: a line of how far it is along its top; the left zone, what plays and where, one press
 * to its player, or its remote while cast, or to the session's panel where nothing plays; the middle,
 * the transport by what plays (Medium); the right, the session's people, Talk, the cast's button,
 * the way to the player where the page has no main button of its own, and Session ▴.
 */
function WideBar(props: {
  readonly playing: Playing;
  readonly sessionRef: RefObject<HTMLButtonElement | null>;
  readonly isPanelOpen: boolean;
}): JSX.Element {
  const { playing } = props;
  const { together } = playing;
  return (
    <>
      <Progress playing={playing} />
      <Opener playing={playing} />
      <div className="now-playing__middle">
        <Transport playing={playing} medium={mediumOf(playing)} />
      </div>
      <div className="now-playing__right">
        {together === undefined ? null : <PeopleChips together={together} />}
        {together === undefined ? null : <SessionTalk isOverVideo={false} />}
        <CastButton playing={playing} />
        <MainButton playing={playing} />
        {together === undefined ? null : (
          <SessionButton sessionRef={props.sessionRef} isOpen={props.isPanelOpen} />
        )}
      </div>
    </>
  );
}

/**
 * The middle's transport: a video's back 10, play or pause and forward 10, those this person may use
 * (barControlsFor, R24); nothing for none.
 */
function Transport(props: {
  readonly playing: Playing;
  readonly medium: Medium;
}): JSX.Element | null {
  const { source } = props.playing;
  if (props.medium === "none") {
    return null;
  }
  return (
    <PlayerControls source={source} controls={barControlsFor(source, "desktopBar")} isOverlayRow />
  );
}

/** The phone's bar's transport: play or pause, where this person may use it (barControlsFor, R24). */
function CompactTransport(props: { readonly playing: Playing }): JSX.Element {
  const { source } = props.playing;
  return (
    <div className="now-playing__middle">
      <PlayerControls source={source} controls={barControlsFor(source, "phoneBar")} />
    </div>
  );
}

/** How far along it is, a thin line on the bar's edge; none while nothing plays or its length is unknown. */
function Progress(props: { readonly playing: Playing }): JSX.Element | null {
  const { fileId, source } = props.playing;
  if (fileId === 0 || source.durationMs <= 0) {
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
 * The left zone, and the phone card's whole press: the picture, the title and, in the accent, where
 * and with whom it plays and how far; a link to its player, or its remote while cast, a press that
 * opens the session's panel in a session where nothing plays, and nothing to press with a receiver
 * ready and nothing on it.
 */
function Opener(props: { readonly playing: Playing }): JSX.Element {
  const { t, i18n } = useTranslation();
  const { playing } = props;
  const isIdleSession = playing.together !== undefined && playing.fileId === 0;
  const drawn = (
    <>
      <span className="now-playing__thumb">
        <Poster sourceSha256={playing.posterSha256} isTile />
      </span>
      <span className="now-playing__words">
        <span className="now-playing__title">
          {isIdleSession ? t("nowPlaying.idle") : playing.title}
        </span>
        <span className="now-playing__state">{stateLine(t, playing, i18n.language)}</span>
      </span>
    </>
  );
  if (isIdleSession) {
    return (
      <button
        type="button"
        className="now-playing__open"
        aria-label={t("nowPlaying.toSession")}
        aria-haspopup="dialog"
        onClick={openSessionPanel}
      >
        {drawn}
      </button>
    );
  }
  if (playing.fileId === 0) {
    return <div className="now-playing__open">{drawn}</div>;
  }
  return (
    <Link
      to={playRouteOf(playing)}
      className="now-playing__open"
      label={t(playing.cast === undefined ? "nowPlaying.toVideo" : "nowPlaying.toRemote")}
    >
      {drawn}
    </Link>
  );
}

/**
 * The sub-line (D740's slice 7): "On ‹device› · with ‹names› · ‹where it stands› / ‹its length›",
 * each part there while it is so; in a session where nothing plays, who is waiting in it.
 */
function stateLine(t: TFunction, playing: Playing, language: string): string {
  const { cast, together, fileId, source } = playing;
  const names = together?.names ?? [];
  if (together !== undefined && fileId === 0) {
    return waitingLine(t, names);
  }
  const parts: string[] = [];
  if (cast !== undefined) {
    parts.push(t("nowPlaying.on", { name: cast.receiverName }));
  }
  if (names.length > 0) {
    parts.push(t(parts.length === 0 ? "nowPlaying.withStart" : "nowPlaying.with", { names }));
  }
  if (fileId !== 0 && source.durationMs > 0) {
    parts.push(
      t("nowPlaying.place", {
        at: clockText(Math.min(source.atMs, source.durationMs), language),
        length: clockText(source.durationMs, language),
      }),
    );
  }
  return parts.join(" · ");
}

/** Who waits in a session where nothing plays, or that nobody else has joined. */
function waitingLine(t: TFunction, names: readonly string[]): string {
  if (names.length === 0) {
    return t("nowPlaying.nobodyYet");
  }
  return names.length === 1
    ? t("nowPlaying.waitingOne", { names })
    : t("nowPlaying.waiting", { names });
}

/** The others in the session as their chips, each lit while they talk (D740 §2, D745 §2). */
function PeopleChips(props: { readonly together: TogetherPart }): JSX.Element | null {
  const { t } = useTranslation();
  const { people, names } = props.together;
  if (names.length === 0) {
    return null;
  }
  return (
    <ul className="now-playing__people" aria-label={t("nowPlaying.people", { names })}>
      {people.map((person) =>
        person.isYou ? null : (
          <li key={person.memberId}>
            <PersonChip
              letters={chipLetter(person.name)}
              joinOrder={person.joinOrder}
              isTalking={person.isTalking}
            />
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * The cast's button, in the status blue while this device casts (D740's slice 7), faint as last heard
 * while reconnecting: it opens Play on (cast-dialog.tsx) grown out of it, the devices to cast to, or,
 * while cast, where it plays and Stop casting.
 */
function CastButton(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const { cast } = playing;
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const label =
    cast === undefined
      ? t("nowPlaying.castNone")
      : t("nowPlaying.castTo", { name: cast.receiverName });
  const close = (): void => {
    setIsOpen(false);
  };
  return (
    <>
      <span
        className="now-playing__cast"
        title={playing.isLastHeard ? t("nowPlaying.asLastHeard") : undefined}
      >
        <IconButton
          ref={ref}
          label={label}
          icon={<CastIcon />}
          mark={castMark(playing)}
          isExpanded={isOpen}
          onClick={() => {
            setIsOpen(true);
          }}
        />
      </span>
      {isOpen ? (
        <LaterScreen resetKey="cast-dialog">
          <GrownFromOpener openerRef={ref} tab={<CastIcon />}>
            <CastDialog film={hostsFilmOf(playing)} onClose={close} />
          </GrownFromOpener>
        </LaterScreen>
      ) : null}
    </>
  );
}

/** The cast button's colour: blue while cast, faint as last heard, unmarked with no cast. */
function castMark(playing: Playing): "running" | "asLastHeard" | undefined {
  if (playing.cast === undefined) {
    return undefined;
  }
  return playing.isLastHeard ? "asLastHeard" : "running";
}

/**
 * The film a cast started from the bar moves, from where it stands: the session's this tab hosts;
 * none for a guest, whose cast follows the group with no film of its own (D371 §4).
 */
function hostsFilmOf(playing: Playing): CastFilm | undefined {
  const { source, together } = playing;
  return playing.fileId === 0 || together?.isHost !== true
    ? undefined
    : {
        fileId: playing.fileId,
        start: startAtOrResume(source.isReady ? source.atMs : undefined),
        isPaused: source.isPaused,
      };
}

/**
 * The bar's filled main button, to the video or, while cast, to its remote; none while nothing plays,
 * and none where the page has a filled main button of its own (page-main-button.ts): a page has one.
 */
function MainButton(props: { readonly playing: Playing }): JSX.Element | null {
  const { t } = useTranslation();
  const { playing } = props;
  const hasPageItsOwn = usePageHasAMainButton();
  if (playing.fileId === 0 || hasPageItsOwn) {
    return null;
  }
  return (
    <Link to={playRouteOf(playing)} className="now-playing__main">
      {t(playing.cast === undefined ? "nowPlaying.backToVideo" : "nowPlaying.remote")}
    </Link>
  );
}

/** Session ▴, in the status blue's outline: it opens the session's panel grown out of it (D740 §1). */
function SessionButton({
  sessionRef,
  isOpen,
}: {
  readonly sessionRef: RefObject<HTMLButtonElement | null>;
  readonly isOpen: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      ref={sessionRef}
      className="now-playing__session"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={openSessionPanel}
    >
      {t("nowPlaying.session")}
      <span aria-hidden="true"> ▴</span>
    </button>
  );
}

/**
 * The phone's card, over its tabs (D740's slice 7): its press the left zone's, to the player or the
 * remote, or to the session's sheet where nothing plays, whose controls the player and the sheet
 * hold; play or pause beside it, and while a session is on Session ▴, which opens the session's panel
 * as a sheet (the owner, 2026-12-18); a thin line of how far it is along its foot.
 */
function CompactBar(props: {
  readonly playing: Playing;
  readonly sessionRef: RefObject<HTMLButtonElement | null>;
  readonly isPanelOpen: boolean;
}): JSX.Element {
  const { playing } = props;
  return (
    <>
      <Opener playing={playing} />
      {mediumOf(playing) === "none" ? null : <CompactTransport playing={playing} />}
      {playing.together === undefined ? null : (
        <SessionButton sessionRef={props.sessionRef} isOpen={props.isPanelOpen} />
      )}
      <Progress playing={playing} />
    </>
  );
}
