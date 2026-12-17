// SPDX-License-Identifier: MPL-2.0

/**
 * The one Play button (D740 §1, plans/playback-2026-12-17.md): a split, whose left part acts and whose
 * right part says where it goes and opens the picker of where. The film's, the episode's and the
 * series' pages draw it, each with its own words for the left part while nothing else is on.
 */

import "./play-button.css";
import "./play-words.ts";

import { use, useRef, useState, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { tabStorage } from "./browser-storage.ts";
import { Link } from "./link.tsx";
import { useLive } from "./page-live.ts";
import { usePhoneWidth } from "./phone-width.ts";
import { PlayIcon } from "./player-icons.tsx";
import { GrownFromOpener } from "./popover.tsx";
import { fromTheStart, resumes, type PlayStart, type Route } from "./router.ts";
import { LaterScreen } from "./screen-load.tsx";
import { CastDialog } from "./start-dialog-code.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { TogetherDialog } from "./together-dialog-code.tsx";
import { useMembership } from "./together-membership.ts";

/**
 * The film a page's Play plays: its file, the title it plays as (B0 question 20), and where it
 * starts while nothing else is on: where its person stopped unless start says otherwise (Next up's
 * episode, from the beginning: D743 §4).
 */
interface PlayedFilm {
  readonly fileId: number;
  readonly itemId?: number | undefined;
  readonly start?: PlayStart | undefined;
}

/**
 * Where a Play goes and what its left part does, from what is on now: a cast this device sends
 * (castTo), a Watch Together session this tab hosts, both, or neither.
 */
interface PlayGoes {
  /** The device a cast this device sends plays on, its receiver having taken it; undefined for none. */
  readonly castTo: string | undefined;
  /** The film that cast plays, 0 while its receiver is ready with none. */
  readonly castFileId: number;
  readonly isHosting: boolean;
}

/** Where a Play goes now (PlayGoes). */
export function usePlayGoes(): PlayGoes {
  const { sending } = useLive();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const taken = sending?.isAccepted === true ? sending : undefined;
  return { castTo: taken?.receiverName, castFileId: taken?.fileId ?? 0, isHosting };
}

/**
 * The right part's words, where every Play goes (the handoff's board 1): "on this device", or "on"
 * the cast's device, with " · together" while this tab hosts a session.
 */
function destinationText(t: TFunction, goes: PlayGoes): string {
  const where =
    goes.castTo === undefined
      ? t("playButton.onThisDevice")
      : t("playButton.onDevice", { name: goes.castTo });
  return goes.isHosting ? t("playButton.together", { where }) : where;
}

/**
 * The left part, by what is on (the handoff's boards 2, 4 and 7): with this film cast, Open remote,
 * to its play page, whose video's area is its remote; with another film cast, the page's own words,
 * whose play page sends this film there with no question (PlayOrSendOn); with a session hosted, Play for everyone,
 * from the start (board 4: "In a session, Play starts from the beginning for everyone"); else the
 * page's own words (said undefined), which start where the film's start says (PlayedFilm).
 */
function actionOf(
  goes: PlayGoes,
  film: PlayedFilm,
): {
  readonly said?: "playButton.openRemote" | "playButton.playForEveryone";
  readonly to: Route;
} {
  if (goes.castTo !== undefined && goes.castFileId === film.fileId) {
    return { said: "playButton.openRemote", to: { ...playRoute(film), start: resumes } };
  }
  if (goes.isHosting) {
    return {
      said: "playButton.playForEveryone",
      to: { ...playRoute(film), start: fromTheStart },
    };
  }
  return { to: { ...playRoute(film), start: film.start ?? resumes } };
}

/** The Play page of film, from where its person stopped. */
function playRoute(film: PlayedFilm): Extract<Route, { screen: "play" }> {
  return film.itemId === undefined
    ? { screen: "play", fileId: film.fileId, start: resumes }
    : { screen: "play", fileId: film.fileId, itemId: film.itemId, start: resumes };
}

/** What of the picker is open: the picker itself, Watch Together's dialog it opened, or none. */
type Shown = "picker" | "together" | undefined;

/**
 * The split Play button: its left part, a link that plays (actionOf), Play's triangle before its
 * words; its right part, where it goes (destinationText) and a press to change it, which opens the
 * picker (cast-dialog.tsx): this device, the person's devices, the browser's own list and, for who
 * may start a session, Watch together, whose dialog replaces the picker's as a dialog opened from a
 * dialog does (ui.md rule 6). A device picked there takes a cast of this film at once, so every Play
 * after goes there until the cast is stopped.
 */
export function PlayButton(props: {
  readonly film: PlayedFilm;
  /** The left part's words while nothing is cast or hosted: "Play", "Resume at 33:45", "Play S1 E1". */
  readonly words: string;
}): JSX.Element {
  const { t } = useTranslation();
  const goes = usePlayGoes();
  const canStart = use(CanStartTogetherContext);
  const [shown, setShown] = useState<Shown>(undefined);
  const whereRef = useRef<HTMLButtonElement>(null);
  const isPhone = usePhoneWidth();
  const action = actionOf(goes, props.film);
  const where = destinationText(t, goes);
  const close = (): void => {
    setShown(undefined);
  };
  return (
    <div className="play-button">
      <Link to={action.to} className="title__play">
        <PlayIcon className="title__play-icon" />
        {action.said === undefined ? props.words : t(action.said)}
      </Link>
      <button
        type="button"
        ref={whereRef}
        className="play-button__where"
        aria-haspopup="dialog"
        aria-expanded={shown !== undefined}
        aria-label={t("playButton.change", { where })}
        onClick={() => {
          setShown("picker");
        }}
      >
        <span>{where}</span>
        <span className="play-button__mark" aria-hidden="true">
          ▾
        </span>
      </button>
      {shown === "picker" ? (
        <PlayOnPicker
          film={props.film}
          openerRef={isPhone ? undefined : whereRef}
          tab={<span>{where} ▾</span>}
          together={canStart ? { isOn: goes.isHosting, onPick: setShown } : undefined}
          onClose={close}
        />
      ) : null}
      {shown === "together" ? (
        <LaterScreen resetKey="together-dialog">
          <TogetherDialog onClose={close} />
        </LaterScreen>
      ) : null}
    </div>
  );
}

/**
 * The picker, Play on, a pop-up grown out of openerRef's button, the where it changes; with none, as
 * on a phone, a sheet from the screen's bottom, as every dialog is there (the handoff's boards 1 and 9).
 */
function PlayOnPicker(props: {
  readonly film: PlayedFilm;
  readonly openerRef: RefObject<HTMLButtonElement | null> | undefined;
  readonly tab: ReactNode;
  /** Its Watch together, for who may start a session: picked, shows (onPick) Watch Together's dialog. */
  readonly together:
    { readonly isOn: boolean; readonly onPick: (shown: "together") => void } | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { together } = props;
  return (
    <LaterScreen resetKey="cast-dialog">
      <GrownFromOpener openerRef={props.openerRef} tab={props.tab}>
        <CastDialog
          film={{ ...props.film, start: props.film.start ?? resumes }}
          together={
            together === undefined
              ? undefined
              : {
                  isOn: together.isOn,
                  onPick: () => {
                    together.onPick("together");
                  },
                }
          }
          onClose={props.onClose}
        />
      </GrownFromOpener>
    </LaterScreen>
  );
}
