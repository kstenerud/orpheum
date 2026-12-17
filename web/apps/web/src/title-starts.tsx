// SPDX-License-Identifier: MPL-2.0

/**
 * The starts on a title's page (D722 §7, D740 §1): the one Play button (play-button.tsx), which says
 * where it plays and opens the picker of where, a cast's device and Watch Together among them; then
 * the second start: Start over where its person stopped partway, or, while this tab hosts a session
 * (whose Play starts everyone from the beginning), Resume at its person's own place (the handoff's
 * board 4), and Start over for everyone while that session is cast (board 7).
 */

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { Link } from "./link.tsx";
import { PlayButton } from "./play-button.tsx";
import { usePlayGoes } from "./play-goes.ts";
import { fromTheStart, resumes } from "./router.ts";

/** The title a page's starts play: its file, the title it plays as, and where its person stopped. */
interface Started {
  readonly fileId: number;
  /** The title the page shows, which its file plays as (B0 question 20). */
  readonly itemId: number;
  readonly resumeMs: number;
}

/**
 * The actions row's starts: the Play button, saying Resume at the point where its person stopped
 * partway, which plays from there as Play always has (the server's resume position); then the second
 * start (TitleStarts' doc).
 */
export function TitleStarts(props: Started): JSX.Element {
  const { t, i18n } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const goes = usePlayGoes();
  const resumeText = resumeMs > 0 ? clockText(resumeMs, i18n.language) : undefined;
  const isCast = goes.castTo !== undefined && goes.castFileId !== 0;
  const words =
    resumeText === undefined ? t("title.play") : t("playButton.resumeAt", { at: resumeText });
  return (
    <>
      <PlayButton film={{ fileId, itemId }} words={words} />
      <SecondStart
        film={{ fileId, itemId }}
        isHosting={goes.isHosting}
        isCast={isCast}
        resumeText={resumeText}
      />
    </>
  );
}

/**
 * The start beside Play: while a hosted session is cast, Start over for everyone; while one is hosted,
 * Resume at its person's own place, where they stopped; else Start over, where they stopped partway.
 */
function SecondStart(props: {
  readonly film: { readonly fileId: number; readonly itemId: number };
  readonly isHosting: boolean;
  readonly isCast: boolean;
  readonly resumeText: string | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { film, isHosting, isCast, resumeText } = props;
  if (isHosting && isCast) {
    return (
      <Link to={{ screen: "play", ...film, start: fromTheStart }} className="title__action">
        {t("playButton.startOverForEveryone")}
      </Link>
    );
  }
  if (resumeText === undefined) {
    return null;
  }
  if (isHosting) {
    return (
      <Link to={{ screen: "play", ...film, start: resumes }} className="title__action">
        {t("playButton.resumeAt", { at: resumeText })}
      </Link>
    );
  }
  return (
    <Link to={{ screen: "play", ...film, start: fromTheStart }} className="title__action">
      {t("play.startOver")}
    </Link>
  );
}
