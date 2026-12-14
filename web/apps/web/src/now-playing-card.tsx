// SPDX-License-Identifier: MPL-2.0

/**
 * The session card (D722 §7): the one card of what plays elsewhere, which the bar's signs open over
 * whatever page is shown and which never moves it (session-card-open.ts). What plays and how far it
 * is, with Pause; the cast's part, where it plays, Change device and Stop casting; the Watch
 * Together session's part, who is in it, a host's Invite and a guest's Leave; and the way back to
 * the player. A phone draws it as a sheet, as every dialog there.
 */

import "./now-playing-words.ts";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useCastEnding } from "./cast-ending.ts";
import { CastTargets } from "./cast-to.tsx";
import type { CastFilm } from "./cast.ts";
import { clockText } from "./date-time-text.ts";
import { CastIcon, TogetherIcon } from "./icons.tsx";
import { Cluster } from "./layout.tsx";
import { Link } from "./link.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import type { Playing, TogetherPart } from "./now-playing-read.tsx";
import { useLive } from "./page-live.ts";
import { PlayerControls } from "./player-controls.tsx";
import { Poster } from "./poster.tsx";
import { resumes, startAtOrResume } from "./router.ts";
import { LaterScreen } from "./screen-load.tsx";
import {
  closeSessionCard,
  openDeviceChange,
  useClosesTheDevicesOnceTaken,
} from "./session-card-open.ts";
import { StatusNote } from "./status-note.tsx";
import { TogetherDialog } from "./together-dialog-code.tsx";
import { LeaveButton } from "./together-leave.tsx";
import { useSessionEnd } from "./together-session-end.ts";

/**
 * The card of playing; its host's Invite shows the session's own dialog in its place
 * (together-dialog.tsx), where its links are made and it is ended, closed with the card.
 */
export function SessionCard(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const [isInviting, setIsInviting] = useState(false);
  const { playing } = props;
  if (isInviting) {
    return (
      <LaterScreen resetKey="together-dialog">
        <TogetherDialog onClose={closeSessionCard} />
      </LaterScreen>
    );
  }
  return (
    <ModalDialog
      label={t("nowPlaying.card")}
      heading={t("nowPlaying.card")}
      onClose={closeSessionCard}
      footer={<DialogClose onClose={closeSessionCard} />}
    >
      <div className="session-card">
        <CardHead playing={playing} />
        {playing.cast === undefined ? null : <CastPart cast={playing.cast} playing={playing} />}
        {playing.together === undefined ? null : (
          <TogetherSection
            together={playing.together}
            onInvite={() => {
              setIsInviting(true);
            }}
          />
        )}
        {playing.fileId === 0 ? null : (
          <Link
            to={{ screen: "play", fileId: playing.fileId, start: resumes }}
            className="session-card__back"
          >
            {t("nowPlaying.backToPlayer")}
          </Link>
        )}
      </div>
    </ModalDialog>
  );
}

/** What plays: its poster and name, how far it is of its length, and Pause. */
function CardHead(props: { readonly playing: Playing }): JSX.Element {
  const { t, i18n } = useTranslation();
  const { playing } = props;
  const { source } = playing;
  const hasLength = playing.fileId !== 0 && source.durationMs > 0;
  return (
    <div className="session-card__head">
      <span className="session-card__poster">
        <Poster sourceSha256={playing.posterSha256} isTile />
      </span>
      <div className="session-card__film">
        <p className="session-card__title">{playing.title}</p>
        {hasLength ? (
          <>
            <p className="session-card__place">
              {t("nowPlaying.place", {
                at: clockText(source.atMs, i18n.language),
                length: clockText(source.durationMs, i18n.language),
              })}
            </p>
            <progress
              className="now-playing__progress"
              aria-hidden="true"
              max={source.durationMs}
              value={Math.min(source.atMs, source.durationMs)}
            />
          </>
        ) : null}
      </div>
      {playing.fileId === 0 ? null : <PlayerControls source={source} controls={["play"]} />}
    </div>
  );
}

/** The film the card's Change device moves: what plays, from where it stands, paused where it is. */
function filmToMove(playing: Playing): CastFilm | undefined {
  const { source } = playing;
  return playing.fileId === 0
    ? undefined
    : {
        fileId: playing.fileId,
        start: startAtOrResume(source.isReady ? source.atMs : undefined),
        isPaused: source.isPaused,
      };
}

/**
 * The cast's part: where it plays; Change device, which shows the devices in the card's place; and
 * Stop casting, tried once more where its first try fails and saying why where both do (cast-ending.ts).
 */
function CastPart(props: { readonly cast: CastSending; readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { cast, playing } = props;
  const name = cast.receiverName;
  const { isBusy, problem, end } = useCastEnding(cast.castId, "stopped");
  return (
    <section className="session-card__part" aria-labelledby="session-card-cast">
      <h3 id="session-card-cast" className="session-card__where">
        <CastIcon />
        {playing.fileId === 0 ? t("cast.readyOn", { name }) : t("cast.playingOn", { name })}
      </h3>
      {playing.isLastHeard ? (
        <p className="session-card__note">{t("nowPlaying.asLastHeard")}</p>
      ) : null}
      <Cluster space="3">
        <button
          type="button"
          onClick={() => {
            openDeviceChange(filmToMove(playing));
          }}
        >
          {t("nowPlaying.changeDevice")}
        </button>
        <button type="button" disabled={isBusy} onClick={end}>
          {t("cast.stop")}
        </button>
      </Cluster>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </section>
  );
}

/** The session's part: who watches with this person, and the host's Invite or the guest's Leave. */
function TogetherSection(props: {
  readonly together: TogetherPart;
  readonly onInvite: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { together } = props;
  return (
    <section className="session-card__part" aria-labelledby="session-card-together">
      <h3 id="session-card-together" className="session-card__where">
        <TogetherIcon />
        {together.names.length === 0
          ? t("nowPlaying.watchingAlone")
          : t("nowPlaying.watchingWith", { names: together.names })}
      </h3>
      <Cluster space="3">
        {together.isHost ? (
          <button type="button" onClick={props.onInvite}>
            {t("nowPlaying.invite")}
          </button>
        ) : (
          <GuestLeave together={together} />
        )}
      </Cluster>
    </section>
  );
}

/** A guest's Leave, which ends the session here as any end does: the card closed, the page home and told. */
function GuestLeave(props: { readonly together: TogetherPart }): JSX.Element {
  const { over } = useSessionEnd(true, undefined);
  return (
    <LeaveButton
      membership={props.together.membership}
      onLeft={(reason) => {
        closeSessionCard();
        over.end(reason);
      }}
    />
  );
}

/**
 * The devices the card's Change device offers, in its place: a cast started to one moves film there
 * from where it stood, the cast it replaces ended by the server as the new one is asked (D520 §1),
 * and they close once the new one is taken; until then they say the asking, with its Cancel.
 */
export function DeviceChange(props: { readonly film: CastFilm | undefined }): JSX.Element {
  const { t } = useTranslation();
  const { sending, isSendingKnown } = useLive();
  useClosesTheDevicesOnceTaken(sending?.isAccepted === true ? sending.castId : undefined);
  const { film } = props;
  return (
    <ModalDialog
      label={t("nowPlaying.devices")}
      heading={t("nowPlaying.devices")}
      onClose={closeSessionCard}
      footer={<DialogClose onClose={closeSessionCard} />}
    >
      {isSendingKnown ? (
        <CastTargets
          film={() => film}
          onAirPlayPressed={closeSessionCard}
          onChromecastPicked={closeSessionCard}
        />
      ) : (
        <StatusNote told={{ kind: "loading", text: t("common.loading") }} />
      )}
    </ModalDialog>
  );
}
