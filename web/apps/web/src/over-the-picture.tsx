// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { CentreNote } from "./centre-note.tsx";
import { PauseMarkShown } from "./pause-mark-shown.tsx";
import { Pill } from "./pill.tsx";
import type { PlayerSound, PlayerSource } from "./playback-target.ts";
import { StartRefusedShown } from "./start-refused-shown.tsx";
import type { PictureSigns } from "./overlay-answers.ts";
import type { SeekFeedback } from "./player-taps.ts";

/**
 * What shows over the picture, outside the overlay's rows (standards/ui.md, over the film, rule 15):
 * in the centre one Pill at a time, the volume a moment, the line over a film the browser would not
 * start, or the pause mark a moment as the film pauses (D701 §2), the newer replacing the older; and
 * a double tap's seek in the third tapped, the one Pill outside the centre. A pause opens no overlay
 * (D701 §1, amending D655), so the mark is what says the press took.
 */
export function OverThePicture(
  props: PictureSigns & { readonly source: PlayerSource },
): JSX.Element {
  const { source } = props;
  const isRefusedShown = props.isStartRefused && source.isPaused && !props.isVolumeShown;
  const isCentreTaken = isRefusedShown || props.isVolumeShown;
  return (
    <>
      <StartRefusedShown isShown={isRefusedShown} />
      {isCentreTaken ? null : (
        <PauseMarkShown key={props.pauseMark?.count} mark={props.pauseMark} />
      )}
      <SeekFeedbackShown feedback={props.seekFeedback} />
      <VolumeShown sound={source.sound} isShown={props.isVolumeShown} />
    </>
  );
}

/**
 * A double-tap seek's "+10" or "−10", stacking as "+20", centred in the third tapped, fading
 * shortly after the last tap (D415 §5): a silent Pill, as the seek is what a screen reader's user
 * has, not a second announcement; it takes no pointer and no focus.
 */
function SeekFeedbackShown(props: {
  readonly feedback: SeekFeedback | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { feedback } = props;
  if (feedback === undefined) {
    return null;
  }
  const key =
    feedback.direction === 1 ? "playerControls.seekedForward" : "playerControls.seekedBack";
  return (
    <span
      className="player-overlay-seeked"
      data-side={feedback.direction === 1 ? "right" : "left"}
      data-shown={feedback.isShown ? "" : undefined}
      aria-hidden="true"
    >
      <Pill voice="silent">{t(key, { seconds: feedback.seconds })}</Pill>
    </span>
  );
}

/**
 * The volume + or − left, a volume Pill in the middle of the film a moment (useVolumeShown); muted
 * is none. Its place stays while it is hidden, the Pill drawn only while it shows, so a page's own
 * line over the film is the one status there meanwhile.
 */
export function VolumeShown(props: {
  readonly sound: PlayerSound | undefined;
  readonly isShown: boolean;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { sound } = props;
  if (sound === undefined) {
    return null;
  }
  const percent = sound.isMuted ? 0 : Math.round(sound.volume * 100);
  return (
    <CentreNote className="player-overlay-volume" isHidden={!props.isShown}>
      {props.isShown ? (
        <Pill voice="volume">{t("playerControls.volumeLevel", { percent })}</Pill>
      ) : null}
    </CentreNote>
  );
}

/** The volume's showing, for the files that took it from here (volume-shown.ts). */
