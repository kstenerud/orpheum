// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import "./now-playing-words.ts";

import { use, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { PlayerSource } from "./playback-target.ts";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { useEndsAt } from "./ends-at.ts";
import { useIsFullScreen } from "./full-screen.ts";
import { layoutNow } from "./layout-decision.ts";
import { ClockTimes, shownPositionMsOf, Timeline } from "./timeline.tsx";

/**
 * The one timeline over a playback target (D555 §8, §10): the film's place on its slider, a seek
 * sent to the target, disabled until the target is ready (or as isDisabled says), and always where
 * its seeks are not taken (canSeek: a guest's whose link gives none, R24), and its times,
 * in it (the bar's) or apart in a span of timesClassName (the overlay's and the cast remote's, the
 * time under it). The Play page's bar, its overlay and the cast remote draw it, so
 * each reads the target alone, and the film's scrub-bar pictures where the page gives them
 * (ScrubPicturesContext). The times apart say when the film ends, in the one wording the bar says it
 * in, "18:02 / 44:10 · Ends 21:40" (nowPlaying.endsAt), only where no bar shows it: in full screen and
 * on a television, always, by touch and mouse alike (P10, D787 §11). Elsewhere the bar says it, and
 * the timeline the position alone. No Ends while the film's length is not known.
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
  // Where no bar is drawn, which says it otherwise (P10).
  const hasNoBar = useIsFullScreen() || layoutNow().form === "television";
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
        isDisabled={target.canSeek === false || (props.isDisabled ?? !target.isReady)}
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
          {hasNoBar && ends !== undefined ? (
            <span className="timeline__ends">{` · ${t("nowPlaying.endsAt", { time: ends })}`}</span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

/** Whether a target's timeline takes a seek: it is ready, and its seeks are taken (canSeek). */
export function isSeekable(target: PlayerSource): boolean {
  return target.isReady && target.canSeek !== false;
}
