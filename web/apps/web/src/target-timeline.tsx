// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { use, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { PlayerSource } from "./playback-target.ts";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { useEndsAt } from "./ends-at.ts";
import { isOnTelevision, useIsTouchPointer } from "./input-mode.ts";
import { usePhoneWidth } from "./phone-width.ts";
import { ClockTimes, shownPositionMsOf, Timeline } from "./timeline.tsx";

/**
 * The one timeline over a playback target (D555 §8, §10): the film's place on its slider, a seek
 * sent to the target, disabled until the target is ready (or as isDisabled says), and its times,
 * in it (the bar's) or apart in a span of timesClassName (the overlay's and the cast remote's, the
 * time under it). The Play page's bar, its overlay and the cast remote draw it, so
 * each reads the target alone, and the film's scrub-bar pictures where the page gives them
 * (ScrubPicturesContext). The times apart say when the film ends, "Ends: 9:41", under them while the
 * pointer rests on the slider or the slider has focus (R52, timeline.css): a title on the times never
 * showed, as the times let the pointer through to the slider. A finger has neither, so a touch device
 * draws none; nor does a phone's player, a window under a phone's width with a mouse too, which says
 * no end (R42); a television, whose remote moves the focus, does.
 */
export function TargetTimeline(props: {
  readonly target: PlayerSource;
  readonly isDisabled?: boolean | undefined;
  /** Whether the slider's arrows are the player's seek commands (Timeline). */
  readonly hasArrowsAsCommands?: boolean | undefined;
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
  /** The class of the span the times are drawn in apart from the slider; undefined: in it. */
  readonly timesClassName?: string | undefined;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { target, timesClassName } = props;
  const isApart = timesClassName !== undefined;
  const pictures = use(ScrubPicturesContext);
  // A television's pointer may say coarse with no finger on it: its remote moves the focus.
  const isSaidByFinger = useIsTouchPointer() && !isOnTelevision();
  const isPhone = usePhoneWidth();
  const ends = useEndsAt(
    target.durationMs === 0 ? undefined : target.durationMs - target.positionMs,
    i18n.language,
  );
  return (
    <>
      <Timeline
        inputRef={props.inputRef}
        label={t("playerControls.where")}
        positionMs={target.positionMs}
        durationMs={target.durationMs}
        isDisabled={props.isDisabled ?? !isSeekable(target)}
        hasArrowsAsCommands={props.hasArrowsAsCommands}
        onSeek={target.seekTo}
        hasTimes={!isApart}
        pictures={pictures}
        hasKnob={target.canSeek !== false}
      />
      {isApart ? (
        <span className={`timeline__times timeline__times--under ${timesClassName}`}>
          <ClockTimes
            positionMs={shownPositionMsOf(target.positionMs, target.durationMs)}
            durationMs={target.durationMs}
          />
        </span>
      ) : null}
      {isApart && !isSaidByFinger && !isPhone && ends !== undefined ? (
        <span className="timeline__times timeline__ends">
          {t("playerControls.endsAt", { time: ends })}
        </span>
      ) : null}
    </>
  );
}

/** Whether a target's timeline takes a seek: it is ready, and its seeks are taken (canSeek). */
export function isSeekable(target: PlayerSource): boolean {
  return target.isReady && target.canSeek !== false;
}
