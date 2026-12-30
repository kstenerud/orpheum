// SPDX-License-Identifier: MPL-2.0

/*
 * The transport's buttons, drawn once for every surface (the client audit's (g), D895 §1): play or
 * pause, a step back or forward, and previous or next, which the player's bar (player-controls.tsx)
 * and the remote's pad (remote-pad.tsx) each lay out as their own. Each is named for its control in
 * the control set (control-set.ts's Control: "play", "seekBack", "seekForward", "previous", "next")
 * and says it in the playerControls words. A surface gives each its size and whether it takes a
 * press now: disabled, out of the focus order (the bar's, while its source is not ready), or
 * unavailable, kept in it (the pad's, while its target is not reached, D548 §9).
 */

import "./play-words.ts";

import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { IconButton, type IconButtonSize } from "./icon-button.tsx";
import type { PlayerSource } from "./playback-target.ts";
import {
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  SeekBackIcon,
  SeekForwardIcon,
} from "./player-icons.tsx";
import { seekStepMs } from "./seek-ahead.ts";
import { useSideTapsOf } from "./side-taps.ts";

/** How a surface draws a transport button, and whether it takes a press now (IconButton's). */
export interface TransportLook {
  /** Its size: the pad's, the overlay's larger play, or unsized, a fingertip's. */
  readonly size?: IconButtonSize | undefined;
  /** Whether it is drawn over a film, on the film's control ground. */
  readonly isOverVideo?: boolean | undefined;
  /** Whether it takes no press and no focus now. */
  readonly isDisabled?: boolean | undefined;
  /** Whether it takes no press now, kept in the focus order (D538 §9). */
  readonly isUnavailable?: boolean | undefined;
}

/** Play or pause source, saying which a press will do. buttonRef is what a page moves focus to. */
export function PlayPauseButton(
  props: TransportLook & {
    readonly source: PlayerSource;
    readonly buttonRef?: RefObject<HTMLDivElement | null> | undefined;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { source, buttonRef, isOverVideo, size, isDisabled, isUnavailable } = props;
  return (
    <IconButton
      ref={buttonRef}
      isOverVideo={isOverVideo}
      size={size}
      label={source.isPaused ? t("playerControls.play") : t("playerControls.pause")}
      icon={source.isPaused ? <PlayIcon /> : <PauseIcon />}
      isDisabled={isDisabled}
      isUnavailable={isUnavailable}
      onClick={source.playOrPause}
    />
  );
}

/**
 * A step back or forward (seekBack, seekForward), seekStepMs from where the film shows, never before
 * the start nor past the end: presses in a row add up, as the source shows each one's place at once.
 */
export function StepButton(
  props: TransportLook & { readonly source: PlayerSource; readonly isForward: boolean },
): JSX.Element {
  const { t } = useTranslation();
  const { source, isForward } = props;
  return (
    <IconButton
      isOverVideo={props.isOverVideo}
      size={props.size}
      label={isForward ? t("playerControls.seekForward") : t("playerControls.seekBack")}
      icon={isForward ? <SeekForwardIcon /> : <SeekBackIcon />}
      isDisabled={props.isDisabled}
      isUnavailable={props.isUnavailable}
      onClick={() => {
        seekStepped(source, isForward ? seekStepMs : -seekStepMs);
      }}
    />
  );
}

/**
 * Previous or next in the sequence (SequenceMoves, D471), onMove playing that video. In a phone
 * overlay's centre cluster its taps reach into the picture's side third (useSideTapsOf); elsewhere a
 * press moves at once.
 */
export function MoveButton(
  props: TransportLook & { readonly isForward: boolean; readonly onMove: () => void },
): JSX.Element {
  const { t } = useTranslation();
  const { buttonRef, onClick } = useSideTapsOf(props.isForward, props.onMove);
  return (
    <IconButton
      ref={buttonRef}
      isOverVideo={props.isOverVideo}
      size={props.size}
      label={props.isForward ? t("playerControls.next") : t("playerControls.previous")}
      icon={props.isForward ? <NextIcon /> : <PreviousIcon />}
      isDisabled={props.isDisabled}
      isUnavailable={props.isUnavailable}
      onClick={onClick}
    />
  );
}

/** Seeks source byMs from where it stands, kept within the film. */
function seekStepped(source: PlayerSource, byMs: number): void {
  const mostMs = source.durationMs > 0 ? source.durationMs : Number.POSITIVE_INFINITY;
  source.seekTo(Math.min(Math.max(0, source.positionMs + byMs), mostMs));
}
