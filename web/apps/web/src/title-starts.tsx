// SPDX-License-Identifier: MPL-2.0

/**
 * The starts on a title's page (D722 §7, the plan's question 6): Play, which says where and with
 * whom it plays while a cast or a Watch Together session is on; Start over; and, while neither is
 * on, the two ways to start one, "Play on…", which shows the devices and casts this title to the one
 * picked, and "Watch together", which opens the session's dialog. Each dialog is in a chunk
 * of its own (start-dialog-code.tsx). A start stays under its own open dialog until that closes: gone
 * with the session or cast started in it, it would take the dialog with it.
 */

import "./play-words.ts";

import { use, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { tabStorage } from "./browser-storage.ts";
import type { CastFilm } from "./cast.ts";
import { clockText } from "./date-time-text.ts";
import { Link } from "./link.tsx";
import { useLive } from "./page-live.ts";
import { PlayIcon } from "./player-icons.tsx";
import { fromTheStart, resumes } from "./router.ts";
import { LaterScreen } from "./screen-load.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { TogetherDialog } from "./together-dialog-code.tsx";
import { useMembership } from "./together-membership.ts";
import { CastDialog } from "./start-dialog-code.tsx";

/** The title a page's starts play: its file, the title it plays as, and where its person stopped. */
interface Started {
  readonly fileId: number;
  /** The title the page shows, which its file plays as (B0 question 20). */
  readonly itemId: number;
  readonly resumeMs: number;
}

/**
 * The actions row's starts: Play, or, where its person stopped partway, Resume with the point,
 * which plays from there as Play always has (the server's resume position), and Start over, from its
 * start; Play's triangle before its word (plans/info-page-revamp.md). Then the ways to start a cast
 * and a session, each only while none is on: one on, Play itself says it.
 */
export function PlayActions(props: Started): JSX.Element {
  const { t, i18n } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const { sending } = useLive();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const castTo = sending?.isAccepted === true ? sending.receiverName : undefined;
  const isResuming = resumeMs > 0;
  const resumeText = isResuming ? clockText(resumeMs, i18n.language) : undefined;
  return (
    <>
      <Link to={{ screen: "play", fileId, itemId, start: resumes }} className="title__play">
        <PlayIcon className="title__play-icon" />
        {playLabel(t, { isHosting, castTo, resumeText })}
      </Link>
      {isResuming ? (
        <Link
          to={{ screen: "play", fileId, itemId, start: fromTheStart }}
          className="title__action"
        >
          {t("play.startOver")}
        </Link>
      ) : null}
      <PlayOnADevice film={{ fileId, itemId, start: resumes }} isOn={sending !== undefined} />
      <WatchTogetherStart isOn={isHosting} />
    </>
  );
}

/**
 * Play's words: while it plays elsewhere, with the session this tab hosts, on the cast's device, or
 * both; else Resume with the point its person stopped at, or Play.
 */
function playLabel(
  t: TFunction,
  how: {
    readonly isHosting: boolean;
    readonly castTo: string | undefined;
    readonly resumeText: string | undefined;
  },
): string {
  const { isHosting, castTo, resumeText } = how;
  if (castTo !== undefined) {
    return isHosting
      ? t("title.watchTogetherOn", { name: castTo })
      : t("title.playOn", { name: castTo });
  }
  if (isHosting) {
    return t("title.watchTogether");
  }
  return resumeText === undefined ? t("title.play") : t("title.resumeFrom", { at: resumeText });
}

/**
 * "Play on…": the devices, a cast to the one picked playing this title there from where its person
 * stopped. Gone while a cast is on (isOn), but never from under its own dialog, which a cast asked of
 * a device goes on showing: its receiver asked, declining or not answering.
 */
function PlayOnADevice(props: {
  readonly film: CastFilm;
  readonly isOn: boolean;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  if (props.isOn && !isOpen) {
    return null;
  }
  return (
    <>
      <button
        type="button"
        className="title__action"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t("title.playOnADevice")}
      </button>
      {isOpen ? (
        <LaterScreen resetKey="cast-dialog">
          <CastDialog
            film={props.film}
            onClose={() => {
              setIsOpen(false);
            }}
          />
        </LaterScreen>
      ) : null}
    </>
  );
}

/**
 * "Watch together", for who may start a session: the session's dialog, where one is started. Gone
 * while this tab hosts one (isOn), but never from under its own dialog, which shows the session just
 * started in it and its invitations.
 */
function WatchTogetherStart(props: { readonly isOn: boolean }): JSX.Element | null {
  const { t } = useTranslation();
  const canStart = use(CanStartTogetherContext);
  const [isOpen, setIsOpen] = useState(false);
  if (!canStart || (props.isOn && !isOpen)) {
    return null;
  }
  return (
    <>
      <button
        type="button"
        className="title__action"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t("title.watchTogether")}
      </button>
      {isOpen ? (
        <LaterScreen resetKey="together-dialog">
          <TogetherDialog
            onClose={() => {
              setIsOpen(false);
            }}
          />
        </LaterScreen>
      ) : null}
    </>
  );
}
