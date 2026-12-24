// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import { use, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAirPlayHere, useIsOnAirPlay } from "./airplay-here.ts";
import { BrowserCastEntry } from "./browser-cast-entry.tsx";
import { CastTargets } from "./cast-to.tsx";
import { isOnTelevision } from "./input-mode.ts";
import type { CastFilm } from "./cast.ts";
import { resumes, startAtOrResume } from "./router.ts";
import { isPausedHere, isTheGroupsFilmShown, positionPlayedHere } from "./playing-here.ts";
import { useRoute, useServices } from "./services.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { StatusNote } from "./status-note.tsx";
import { stopCastingQuestion, useCastEnding } from "./cast-ending.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { useLive } from "./page-live.ts";
import { LinkGuestsCastContext, type LinkGuestsCast } from "./play-guest.ts";

/**
 * The session sheet's Playing on (session-sheet.tsx, D752 §4): once a receiver has taken a cast, what
 * plays where, the way back to its film and Stop casting, which leaves the sheet open on the screens
 * to play on; else those screens, a pick closing the sheet as it closes Play on.
 */
export function PlayingOn(props: {
  readonly onClose: () => void;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const linkGuests = use(LinkGuestsCastContext);
  const route = useRoute();
  const isSignedIn = useWhoIsHere() === "signedIn";
  if (linkGuests !== undefined) {
    return <LinkGuestsPlayingOn {...linkGuests} onClose={props.onClose} />;
  }
  // Signed in to nothing and in no session, as a guest by link whose session ended with the sheet
  // open: this device alone, a person's screens needing a sign-in (D515 §2).
  return !isSignedIn ? (
    <ThisDevice isPlayingHere={route.screen === "play"} onPick={props.onClose} />
  ) : (
    <PersonsPlayingOn {...props} />
  );
}

/** Playing on for someone signed in, who casts as a person (PlayingOn). */
function PersonsPlayingOn(props: {
  readonly onClose: () => void;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const route = useRoute();
  const { sending } = useLive();
  const fileId = route.screen === "play" ? route.fileId : undefined;
  const taken = sending?.isAccepted === true ? sending : undefined;
  return taken === undefined ? (
    <PlayOnTargets film={props.film} onClose={props.onClose} />
  ) : (
    <CastOnHere sent={taken} isOnItsPage={fileId === taken.fileId} onClose={props.onClose} />
  );
}

/**
 * The screens to play on, this device first: the sheet's Playing on, a cast started there moving the
 * Play page's film it opened over at its position, but a guest's group's film (D364 §1, D371 §4).
 */
function PlayOnTargets(props: {
  readonly onClose: () => void;
  readonly film?: CastFilm | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const { isSendingKnown } = useLive();
  const fileId = route.screen === "play" ? route.fileId : undefined;
  const itemId = route.screen === "play" ? route.itemId : undefined; // what it plays as (B0 question 20)
  const film = (): CastFilm | undefined =>
    props.film ??
    (fileId === undefined || isTheGroupsFilmShown()
      ? undefined
      : {
          fileId,
          itemId,
          start: startAtOrResume(positionPlayedHere(fileId)),
          isPaused: isPausedHere(fileId),
        });
  return isSendingKnown ? (
    <CastTargets
      film={film}
      here={<ThisDevice isPlayingHere={fileId !== undefined} onPick={props.onClose} />}
      onAirPlayPressed={props.onClose}
      // Over a film's page, which says the connect from the pick, with its Cancel (D570 §2).
      onChromecastPicked={fileId === undefined ? undefined : props.onClose}
    />
  ) : (
    <p>{t("common.loading")}</p>
  );
}

/**
 * The picker's first choice, this device ("This TV" on a television, D740's board 44), the current one while no cast is taken: picked, the picker
 * closes and every Play plays here as it did. Its line says the Play page's film plays here now, or
 * that a Play elsewhere plays here (the handoff's boards 25 and 1).
 */
function ThisDevice(props: {
  readonly isPlayingHere: boolean;
  readonly onPick: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className="cast-picker">
      <li>
        <button
          type="button"
          className="cast-picker__choice"
          aria-current="true"
          onClick={props.onPick}
        >
          <span className="cast-picker__name">
            {t(isOnTelevision() ? "cast.thisTelevision" : "cast.thisDevice")}
          </span>
          <span className="cast-picker__what">
            {props.isPlayingHere
              ? t("cast.playingHere")
              : t(isOnTelevision() ? "cast.playsOnTelevision" : "cast.playsHere")}
          </span>
          <span className="cast-picker__mark" aria-hidden="true">
            ✓
          </span>
        </button>
      </li>
    </ul>
  );
}

/**
 * The sheet's taken cast: where it plays, its Stop casting under it, asked first (D822), the sheet
 * staying open.
 */
function CastOnHere(props: {
  readonly sent: CastSending;
  readonly isOnItsPage: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { isBusy, problem, end } = useCastEnding(props.sent.castId, "stopped");
  return (
    <CastOnSection
      sent={props.sent}
      isOnItsPage={props.isOnItsPage}
      problem={problem}
      onClose={props.onClose}
    >
      <ConfirmButton
        label={t("cast.stop")}
        {...stopCastingQuestion(t, props.sent.receiverName)}
        confirmLabel={t("cast.stop")}
        isDisabled={isBusy}
        onConfirm={end}
      />
    </CastOnSection>
  );
}

/** What plays on the screen that took the cast, and the way back to its film off its page. */
function CastOnSection(props: {
  readonly sent: CastSending;
  readonly isOnItsPage: boolean;
  readonly problem: string | undefined;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { sent, onClose, problem } = props;
  const name = sent.receiverName;
  return (
    <section className="cast-on" aria-labelledby="cast-on-heading">
      <h3 id="cast-on-heading">
        {sent.fileId === 0 ? t("cast.readyOn", { name }) : t("cast.playingOn", { name })}
      </h3>
      {sent.fileId === 0 || props.isOnItsPage ? null : (
        <div className="cast-on__buttons">
          <button
            type="button"
            className="title__play"
            onClick={() => {
              onClose();
              navigation.go({ screen: "play", fileId: sent.fileId, start: resumes });
            }}
          >
            {t("cast.backToTheFilm")}
          </button>
        </div>
      )}
      {props.children}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </section>
  );
}

/**
 * Playing on for a guest by link, signed in to nothing, who casts as their membership (D518), a
 * person's screens needing a sign-in (D515 §2): while a Chromecast takes their part, which it is and
 * Stop casting, the sheet staying open, as a person's taken cast; else this device, then Chromecast
 * and AirPlay where offered, as the Cast menu's last choices (BrowserCastEntry), Chromecast waiting
 * while the session is not connected; an AirPlay pick closes the sheet, a Chromecast picked says
 * itself here. While the film plays on AirPlay, AirPlay alone, one cast at a time (D523 §7).
 */
function LinkGuestsPlayingOn(
  props: LinkGuestsCast & { readonly onClose: () => void },
): JSX.Element {
  const route = useRoute();
  const isOnAirPlay = useIsOnAirPlay();
  const airPlayHere = useAirPlayHere();
  const { cast, snapshot, onClose } = props;
  if (cast.castingTo !== undefined) {
    return <LinkGuestsCastOn {...props} name={cast.castingTo} />;
  }
  const isAirPlayOffered = cast.airPlayGrants !== undefined && airPlayHere !== undefined;
  const chromecast =
    cast.isOffered && !isOnAirPlay
      ? { isStale: snapshot?.status !== "connected" || cast.isBusy, onCast: cast.start }
      : undefined;
  return (
    <>
      <ThisDevice isPlayingHere={route.screen === "play"} onPick={onClose} />
      <div className="cast-to">
        <BrowserCastEntry
          chromecast={chromecast}
          airPlay={isAirPlayOffered ? { onPressed: onClose } : undefined}
        />
      </div>
      {cast.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: cast.problem }} />
      )}
    </>
  );
}

/**
 * A guest by link's cast a Chromecast has taken: which it is, and Stop casting, asked first (D822;
 * LinkGuestsPlayingOn).
 */
function LinkGuestsCastOn(props: LinkGuestsCast & { readonly name: string }): JSX.Element {
  const { t } = useTranslation();
  const { name } = props;
  const isPlaying = (props.snapshot?.group?.fileId ?? 0) !== 0;
  return (
    <section className="cast-on" aria-labelledby="cast-on-heading">
      <h3 id="cast-on-heading">
        {isPlaying ? t("cast.playingOn", { name }) : t("cast.castingTo", { name })}
      </h3>
      <ConfirmButton
        label={t("cast.stop")}
        {...stopCastingQuestion(t, name)}
        confirmLabel={t("cast.stop")}
        onConfirm={props.cast.stop}
      />
    </section>
  );
}
