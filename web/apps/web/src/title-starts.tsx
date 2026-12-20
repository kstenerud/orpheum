// SPDX-License-Identifier: MPL-2.0

/**
 * The starts on a title's page (D722 §7, D740 §1, D755 §3): the one Play (play-button.tsx), whose
 * words say what it does now; then From the start, where its person stopped partway or the film is
 * on now, which plays it from its beginning.
 */

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { Link } from "./link.tsx";
import { PlayButton } from "./play-button.tsx";
import { isFilmOn, usePlayGoes } from "./play-goes.ts";
import { fromTheStart } from "./router.ts";

/** The title a page's starts play: its file, the title it plays as, and where its person stopped. */
interface Started {
  readonly fileId: number;
  /** The title the page shows, which its file plays as (B0 question 20). */
  readonly itemId: number;
  readonly resumeMs: number;
}

/**
 * The actions row's starts: Play, saying Resume at the point where its person stopped partway, which
 * plays from there as Play always has (the server's resume position); then From the start, where
 * Play would not start at the beginning.
 */
export function TitleStarts(props: Started): JSX.Element {
  const { t, i18n } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const goes = usePlayGoes();
  const resumeText = resumeMs > 0 ? clockText(resumeMs, i18n.language) : undefined;
  const words =
    resumeText === undefined ? t("title.play") : t("playButton.resumeAt", { at: resumeText });
  const hasFromTheStart = resumeText !== undefined || isFilmOn(goes, fileId);
  return (
    <>
      <PlayButton film={{ fileId, itemId }} words={words} />
      {hasFromTheStart ? (
        <Link
          to={{ screen: "play", fileId, itemId, start: fromTheStart }}
          className="title__action"
        >
          {t("playButton.fromTheStart")}
        </Link>
      ) : null}
    </>
  );
}
