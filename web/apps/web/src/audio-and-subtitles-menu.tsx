// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAudioChoices } from "./audio-tracks.ts";
import { FindSubtitlesOption } from "./find-subtitles-dialog.tsx";
import { ChoicesSubmenu, KeptOpen, SubtitlesMenuOf } from "./over-video-menu.tsx";
import type { PlayerTracks } from "./player-tracks-context.ts";
import { OffsetControl } from "./subtitles.tsx";
import { useSubtitleChoices, useSubtitleStyleChoices } from "./subtitles-hooks.ts";

/**
 * 💬 Audio & subtitles (R61): the film's audio tracks and its subtitles in one menu, one tap away:
 * Sound track, a submenu of the audio tracks where there are more than one; Subtitles, Off and the
 * film's tracks; their style; while a subtitle is on, and only then, its timing, a stepper of
 * 0.1 s steps that repeat while held, kept for the file (subtitle-choice.ts), and Reset, back to
 * in step; then Find subtitles where the page offers it (D407 §8). The timing's
 * rows keep it open; its choices close it. Not drawn where it holds nothing to choose (the owner,
 * 2026-11-23).
 */
export function AudioAndSubtitlesMenu(props: {
  readonly tracks: PlayerTracks;
  readonly onFind: (() => void) | undefined;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { tracks, onFind } = props;
  const choice = tracks.subtitles;
  const audioChoices = useAudioChoices(tracks.audio);
  const subtitleChoices = useSubtitleChoices(choice);
  const styleChoices = useSubtitleStyleChoices(choice);
  if (audioChoices.length < 2 && subtitleChoices.length < 2 && onFind === undefined) {
    return null; // one sound track and Off alone: nothing to choose (the owner, 2026-11-23)
  }
  const isSubtitleOn = choice.chosenTrackKey !== undefined;
  return (
    <SubtitlesMenuOf onOpenChange={props.onOpenChange}>
      <ChoicesSubmenu name={t("play.audio.menu")} choices={audioChoices} />
      <ChoicesSubmenu name={t("play.subtitles.label")} choices={subtitleChoices} />
      {styleChoices.length === 0 ? null : (
        <ChoicesSubmenu name={t("play.subtitles.style")} choices={styleChoices} />
      )}
      {isSubtitleOn ? (
        <SubtitleTiming offsetMs={choice.offsetMs} onMove={choice.shiftOffset} />
      ) : null}
      {onFind === undefined ? null : <FindSubtitlesOption onFind={onFind} />}
    </SubtitlesMenuOf>
  );
}

/**
 * The subtitles' timing in 💬: its stepper, then Reset, which returns it to in step, both keeping
 * the menu open; Reset stays drawn in step, doing nothing, so focus on it is never dropped.
 */
function SubtitleTiming(props: {
  readonly offsetMs: number;
  readonly onMove: (stepMs: number) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { offsetMs, onMove } = props;
  return (
    <>
      <KeptOpen>
        <OffsetControl offsetMs={offsetMs} onMove={onMove} />
      </KeptOpen>
      <KeptOpen>
        <button
          type="button"
          onClick={() => {
            if (offsetMs !== 0) {
              onMove(-offsetMs);
            }
          }}
        >
          {t("play.subtitles.resetTiming")}
        </button>
      </KeptOpen>
    </>
  );
}
