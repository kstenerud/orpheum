// SPDX-License-Identifier: MPL-2.0

/**
 * The starts on a title's page (D722 §7, D740 §1, D755 §3): the one Play, its triangle alone between
 * an episode's ⏮ and ⏭ (play-button.tsx; the owner, 2026-12-20), whose name says what it does now.
 * No From the start anywhere (the owner, 2026-12-20: "get rid of "from start" entirely").
 */

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { clockText } from "./date-time-text.ts";
import { PlayIconLink } from "./play-button.tsx";

/** The title a page's starts play: its file, the title it plays as, and where its person stopped. */
export interface Started {
  readonly fileId: number;
  /** The title the page shows, which its file plays as (B0 question 20). */
  readonly itemId: number;
  readonly resumeMs: number;
}

/**
 * The actions row's Play, named Resume at the point where its person stopped partway, which plays
 * from there as Play always has (the server's resume position).
 */
export function TitleStarts(props: Started): JSX.Element {
  const { t, i18n } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const resumeText = resumeMs > 0 ? clockText(resumeMs, i18n.language) : undefined;
  const words =
    resumeText === undefined ? t("title.play") : t("playButton.resumeAt", { at: resumeText });
  return <PlayIconLink film={{ fileId, itemId }} words={words} />;
}
