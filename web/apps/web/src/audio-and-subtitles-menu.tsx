// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAudioRows } from "./audio-tracks.ts";
import { FindSubtitlesOption } from "./find-subtitles-dialog.tsx";
import { ChoicesSubmenu, KeptOpen, SubtitlesMenuOf } from "./over-video-menu.tsx";
import type { TargetTracks } from "./playback-target.ts";
import { OffsetControl } from "./subtitles.tsx";
import { useSubtitleRows, useSubtitleStyleChoices } from "./subtitles-hooks.ts";

/**
 * 💬 Audio & subtitles (R61), one body over the target's tracks (D903 §2), the video here's and a
 * castee's alike: the film's audio tracks and its subtitles in one menu, one tap away: Sound track,
 * a submenu of the audio tracks where there are more than one; Subtitles, Off and the film's tracks;
 * their style, where the target draws one; while a subtitle is on, and only then, its timing, a
 * stepper of 0.1 s steps that repeat while held, and Reset, back to in step; then Find subtitles
 * where the page offers it (D407 §8). The timing's rows keep it open; its choices close it. Not
 * drawn where it holds nothing to choose (the owner, 2026-11-23).
 */
export function AudioAndSubtitlesMenu(props: {
  readonly tracks: TargetTracks;
  readonly onFind: (() => void) | undefined;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { onFind } = props;
  const { audio, subtitles } = props.tracks;
  const audioRows = useAudioRows(audio);
  const subtitleRows = useSubtitleRows(subtitles);
  const styleRows = useSubtitleStyleChoices(subtitles);
  if (audioRows.length < 2 && subtitleRows.length < 2 && onFind === undefined) {
    return null; // one sound track and Off alone: nothing to choose (the owner, 2026-11-23)
  }
  return (
    <SubtitlesMenuOf onOpenChange={props.onOpenChange}>
      <ChoicesSubmenu name={t("play.audio.menu")} choices={audioRows} />
      <ChoicesSubmenu name={t("play.subtitles.label")} choices={subtitleRows} />
      {styleRows.length === 0 ? null : (
        <ChoicesSubmenu name={t("play.subtitles.style")} choices={styleRows} />
      )}
      {subtitles?.currentKey === undefined ? null : (
        <SubtitleTiming offsetMs={subtitles.offsetMs} onSet={subtitles.setOffsetMs} />
      )}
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
  readonly onSet: (ms: number) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { offsetMs, onSet } = props;
  return (
    <>
      <KeptOpen>
        <OffsetControl
          offsetMs={offsetMs}
          onMove={(stepMs) => {
            onSet(offsetMs + stepMs);
          }}
        />
      </KeptOpen>
      <KeptOpen>
        <button
          type="button"
          onClick={() => {
            if (offsetMs !== 0) {
              onSet(0);
            }
          }}
        >
          {t("play.subtitles.resetTiming")}
        </button>
      </KeptOpen>
    </>
  );
}
