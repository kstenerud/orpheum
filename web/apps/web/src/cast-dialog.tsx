// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CastTargets } from "./cast-to.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { isOnTelevision } from "./input-mode.ts";
import type { CastFilm } from "./cast.ts";
import { resumes, startAtOrResume } from "./router.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { isPausedHere, isTheGroupsFilmShown, positionPlayedHere } from "./playing-here.ts";
import { useRoute, useServices } from "./services.ts";
import { StatusNote } from "./status-note.tsx";
import { useCastEnding } from "./cast-ending.ts";
import { useClosesOnceTaken } from "./cast-dialog-closing.ts";
import { useLive } from "./page-live.ts";

/**
 * Cast's dialog, the Play button's picker (play-button.tsx, D740 §1), with this device first and,
 * given together, Watch together last; which the Play button's where, the sign over a film and the bar's cast button
 * open over whatever page is shown and which never moves it (D384 §2, D722 §6): with no cast, the devices to cast to, a cast started there moving the film of the Play
 * page it opened over to the receiver at its position (D364 §1), but a guest's group's film, which
 * goes with no film, the receiver following the group in the guest's part (D371 §4); with one, what
 * plays where, the way back to its film's page, whose video's area is the cast's remote, and Stop
 * casting.
 */
export function CastDialog(props: {
  readonly onClose: () => void;
  /** The film a cast started here moves, where the page that opened it names one: a title's page (D722 §7). */
  readonly film?: CastFilm | undefined;
  /** Its Watch together, where it is the Play button's picker and its person may start a session. */
  readonly together?: TogetherPick | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const { sending } = useLive();
  const fileId = route.screen === "play" ? route.fileId : undefined;
  const taken = sending?.isAccepted === true ? sending : undefined;
  useClosesOnceTaken(taken?.castId, props.onClose);
  if (taken !== undefined) {
    return <CastOn sent={taken} isOnItsPage={fileId === taken.fileId} onClose={props.onClose} />;
  }
  return (
    <ModalDialog label={t("cast.playOn")} heading={t("cast.playOn")} onClose={props.onClose}>
      <PlayOnTargets film={props.film} together={props.together} onClose={props.onClose} />
    </ModalDialog>
  );
}

/**
 * The session sheet's Playing on (session-sheet.tsx, D752 §4): once a receiver has taken a cast, what
 * plays where, the way back to its film and Stop casting, which leaves the sheet open on the screens
 * to play on; else those screens, a pick closing the sheet as it closes Play on.
 */
export function PlayingOn(props: {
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
 * The screens to play on, this device first and, given together, Watch together last: Play on's
 * body and the sheet's Playing on alike, a cast started there moving the Play page's film it opened
 * over at its position, but a guest's group's film (D364 §1, D371 §4).
 */
function PlayOnTargets(props: {
  readonly onClose: () => void;
  readonly film?: CastFilm | undefined;
  readonly together?: TogetherPick | undefined;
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
      also={props.together === undefined ? undefined : <WatchTogether {...props.together} />}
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

/** The picker's Watch together: whether this tab hosts a session (isOn), and what picking it does. */
interface TogetherPick {
  readonly isOn: boolean;
  readonly onPick: () => void;
}

/**
 * The picker's Watch together, after the devices under "And also", as it goes with any of them (the
 * handoff's board 1): marked while this tab hosts a session; picked, Watch Together's dialog takes
 * the picker's place (ui.md rule 6), where one is started and its people are invited.
 */
function WatchTogether(props: TogetherPick): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className="cast-picker__also" aria-labelledby="cast-picker-also">
      <h2 id="cast-picker-also">{t("cast.andAlso")}</h2>
      <ul className="cast-picker">
        <li>
          <button
            type="button"
            className="cast-picker__choice"
            aria-pressed={props.isOn}
            onClick={props.onPick}
          >
            <span className="cast-picker__name">{t("cast.watchTogether")}</span>
            <span className="cast-picker__what">{t("cast.watchTogetherWhat")}</span>
            {props.isOn ? (
              <span className="cast-picker__mark" aria-hidden="true">
                ✓
              </span>
            ) : null}
          </button>
        </li>
      </ul>
    </section>
  );
}

/**
 * The cast this device sends, in Cast's dialog: on which device it plays, never what plays (the
 * owner, 2026-11-23: "only where we're casting to"), and the way to its film's page where that is
 * not the page shown; at its foot Stop casting alone, its main action and where focus arrives
 * (dialogs-spec), with no Cancel (the owner: "We don't need a cancel button here"; Escape and a
 * press outside still close it), which brings the film back to that page where it is shown
 * (play.tsx's PlayOrSendOn). Stop is tried once more where its first try fails, and closes the
 * dialog once the cast is over; failing twice, it says why and the dialog stays, to try again
 * (principles §28: it hid the failure, the cast going on as the person took it for stopped).
 */
function CastOn(props: {
  readonly sent: CastSending;
  readonly isOnItsPage: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { sent, onClose } = props;
  const { isBusy, problem, end } = useCastEnding(sent.castId, "stopped", onClose);
  return (
    <ModalDialog
      label={t("cast.page")}
      heading={t("cast.page")}
      onClose={onClose}
      footer={
        <button type="button" disabled={isBusy} {...arrivalMark} onClick={end}>
          {t("cast.stop")}
        </button>
      }
    >
      <CastOnSection
        sent={sent}
        isOnItsPage={props.isOnItsPage}
        problem={problem}
        onClose={onClose}
      />
    </ModalDialog>
  );
}

/** The sheet's taken cast: what CastOn says, its Stop casting under it, the sheet staying open. */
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
      <button type="button" disabled={isBusy} onClick={end}>
        {t("cast.stop")}
      </button>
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
