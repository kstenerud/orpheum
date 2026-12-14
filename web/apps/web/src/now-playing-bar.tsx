// SPDX-License-Identifier: MPL-2.0

/**
 * The bar of what plays elsewhere (D722 §6): the film a cast this device sends plays on its receiver,
 * or the film of the Watch Together session it is in, with the controls that work it from any page
 * and the signs that open the session card (now-playing-card.tsx). Read from the same state as the
 * Play page's remote (castee-session.tsx, remote-source.ts), so a press here is a press there. Its
 * code loads once a cast or a session is on (now-playing-code.tsx).
 */

import "./now-playing-words.ts";
import "./now-playing.css";

import type { CastSending } from "@orpheum/sdk";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { CastIcon, TogetherIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { DeviceChange, SessionCard } from "./now-playing-card.tsx";
import {
  useCastPlaying,
  useGuestPlaying,
  useHostPlaying,
  type Playing,
} from "./now-playing-read.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { useLive } from "./page-live.ts";
import { PlayerControls } from "./player-controls.tsx";
import { Poster } from "./poster.tsx";
import { resumes } from "./router.ts";
import { openSessionCard, useSessionCardShown } from "./session-card-open.ts";
import { useMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";

/** The bar's form: a wide bar beside the rail, or a phone's, over its tabs. */
type BarForm = Exclude<NavigationForm, "television">;

/**
 * What plays elsewhere, for the frame: the cast's bar while a receiver has taken one, else the bar
 * of the session this tab hosts, else of the one its person joined as a guest; and the devices of
 * the card's Change device, which outlast the cast they replace (session-card-open.ts).
 */
export function NowPlaying(props: { readonly form: BarForm }): JSX.Element {
  const { sending } = useLive();
  const cast = sending?.isAccepted === true ? sending : undefined;
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  const shown = useSessionCardShown();
  return (
    <>
      {barOf({ cast, hosting, viewing, form: props.form })}
      {shown?.part === "devices" ? <DeviceChange film={shown.film} /> : null}
    </>
  );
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

/** The bar in its form's shape, and the session card while it is open. */
function Bar(props: { readonly playing: Playing; readonly form: BarForm }): JSX.Element {
  const { t } = useTranslation();
  const shown = useSessionCardShown();
  const { playing } = props;
  return (
    <>
      <section
        className={props.form === "tabs" ? "now-playing now-playing--compact" : "now-playing"}
        aria-label={t("nowPlaying.bar")}
      >
        {props.form === "tabs" ? <CompactBar playing={playing} /> : <WideBar playing={playing} />}
      </section>
      {shown?.part === "card" ? <SessionCard playing={playing} /> : null}
    </>
  );
}

/**
 * The wide bar: the film's poster and name, which open its player; the steps, play and the timeline;
 * then the cast's sign, by its device's name, and the session's, by its count of people, each of
 * which opens the session card.
 */
function WideBar(props: { readonly playing: Playing }): JSX.Element {
  const { playing } = props;
  return (
    <>
      <FilmLink playing={playing} />
      <div className="now-playing__controls">
        {playing.fileId === 0 ? null : (
          <PlayerControls source={playing.source} controls={["play", "steps", "timeline"]} />
        )}
      </div>
      <div className="now-playing__signs">
        <CardSigns playing={playing} />
      </div>
    </>
  );
}

/** The film's poster and name: the way to its player, where all its controls are; neither a link while nothing plays. */
function FilmLink(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const drawn = (
    <>
      <span className="now-playing__thumb">
        <Poster sourceSha256={playing.posterSha256} isTile />
      </span>
      <span className="now-playing__title">{playing.title}</span>
    </>
  );
  if (playing.fileId === 0) {
    return <div className="now-playing__film">{drawn}</div>;
  }
  return (
    <Link
      to={{ screen: "play", fileId: playing.fileId, start: resumes }}
      className="now-playing__film"
      label={t("nowPlaying.toPlayer", { title: playing.title })}
    >
      {drawn}
    </Link>
  );
}

/** The cast's sign and the session's, each there while its part is on; both open the one card. */
function CardSigns(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { cast, together, isLastHeard } = props.playing;
  return (
    <>
      {cast === undefined ? null : (
        <button
          type="button"
          className={
            isLastHeard ? "now-playing__sign now-playing__sign--last-heard" : "now-playing__sign"
          }
          aria-label={t("nowPlaying.castTo", { name: cast.receiverName })}
          title={isLastHeard ? t("nowPlaying.asLastHeard") : undefined}
          onClick={openSessionCard}
        >
          <CastIcon />
          <span className="now-playing__sign-text">{cast.receiverName}</span>
        </button>
      )}
      {together === undefined ? null : (
        <button
          type="button"
          className="now-playing__sign"
          aria-label={t("nowPlaying.together", { count: together.count })}
          onClick={openSessionCard}
        >
          <TogetherIcon />
          <span className="now-playing__sign-text">{together.count}</span>
        </button>
      )}
    </>
  );
}

/**
 * A phone's bar, over its tabs: the poster, the film's name and where it plays and with how many,
 * all one press that opens the session card as a sheet; Pause; and a thin line of how far it is.
 */
function CompactBar(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const { source } = playing;
  return (
    <>
      <button
        type="button"
        className="now-playing__open"
        aria-label={t("nowPlaying.openCard", { title: playing.title })}
        onClick={openSessionCard}
      >
        <span className="now-playing__thumb">
          <Poster sourceSha256={playing.posterSha256} isTile />
        </span>
        <span className="now-playing__words">
          <span className="now-playing__title">{playing.title}</span>
          <StateLine playing={playing} />
        </span>
      </button>
      {playing.fileId === 0 ? null : (
        <div className="now-playing__controls">
          <PlayerControls source={source} controls={["play"]} />
        </div>
      )}
      {playing.fileId === 0 || source.durationMs <= 0 ? null : (
        <progress
          className="now-playing__progress"
          aria-hidden="true"
          max={source.durationMs}
          value={Math.min(source.atMs, source.durationMs)}
        />
      )}
    </>
  );
}

/** Where it plays and with how many, in the accent: "On [device]", "With 3". */
function StateLine(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { cast, together } = props.playing;
  return (
    <span className="now-playing__state">
      {cast === undefined ? null : (
        <span className="now-playing__state-part">
          <CastIcon />
          {t("nowPlaying.on", { name: cast.receiverName })}
        </span>
      )}
      {together === undefined ? null : (
        <span className="now-playing__state-part">
          <TogetherIcon />
          {t("nowPlaying.with", { count: together.names.length })}
        </span>
      )}
    </span>
  );
}
