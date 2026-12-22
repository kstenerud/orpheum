// SPDX-License-Identifier: MPL-2.0

/**
 * The starts on a title's page (D722 §7, D740 §1, D755 §3, D774 §6): the one Play, whose name says
 * what it does now; its triangle alone between an episode's ⏮ and ⏭ (play-button.tsx; the owner,
 * 2026-12-20), partway too, where it plays from where its person stopped and the line above the row
 * says where that is, "34:54 / 2:03:00" (D790; the owner, 2026-12-22: "The resume button takes up
 * too much space"); the line says the length alone where Play starts at the beginning (D795).
 * No From the start anywhere (the owner, 2026-12-20: "get rid of "from start" entirely"): the start
 * is had by dragging the timeline back (D773 §3).
 */

import "./now-playing-words.ts";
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
 * The actions row's Play: Play's triangle alone, named Play, or "Resume from" the point where its
 * person stopped partway for a screen reader and a pointer's hover, which plays from there as Play
 * always has (the server's resume position).
 */
export function TitleStarts(props: Started): JSX.Element {
  const { t, i18n } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const words =
    resumeMs > 0
      ? t("playButton.resumeFrom", { at: clockText(resumeMs, i18n.language) })
      : t("title.play");
  return <PlayIconLink film={{ fileId, itemId }} words={words} />;
}

/**
 * The line above the actions row, its timing (D790, D795): where its person stopped out of how long,
 * "34:54 / 2:03:00" as the bar says it (TimesLine); the length alone where Play starts at the
 * beginning, "1:55:00"; the point alone where the length is unknown. Nothing where neither is known.
 */
export function TitleProgress(props: {
  readonly resumeMs: number;
  readonly durationMs: number;
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { resumeMs, durationMs } = props;
  const length = durationMs > 0 ? clockText(durationMs, i18n.language) : undefined;
  const at = resumeMs > 0 ? clockText(resumeMs, i18n.language) : undefined;
  if (at === undefined && length === undefined) {
    return null;
  }
  let said = at ?? length;
  if (at !== undefined && length !== undefined) {
    said = t("nowPlaying.place", { at, length });
  }
  return <p className="title-head__progress">{said}</p>;
}
