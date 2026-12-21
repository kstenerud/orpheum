// SPDX-License-Identifier: MPL-2.0

import { peopleOf } from "./session-voice.ts";
import "./volume-row.css";
import "./play-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { FilmStripIcon, TogetherIcon } from "./icons.tsx";
import type { PlayerSound } from "./playback-target.ts";
import { SoundControls } from "./player-controls.tsx";
import type { OneControl } from "./popover-closing.ts";
import type { VoiceInUse } from "./use-voice.ts";
import { setVoicesBalance, useVoicesBalance, voicesBalance } from "./voices-balance.ts";
import { volumeAfter, stepSound } from "./volume-step.ts";
import { VolumeRange } from "./volume-range.tsx";

/** 🔈's row as the overlay's menu holds it: which slider has focus, and what Up, Down, Left and Right do. */
export interface VolumeRowState {
  /** Where in the row focus is: 0 the film's slider, 1 the Voices ↔ Film slider. */
  readonly focusedAt: number;
  readonly setFocusedAt: (at: number) => void;
  /** Whether the row holds the Voices ↔ Film slider: while another person's voice plays. */
  readonly hasVoices: boolean;
  /** Up and Down step the focused slider; Left and Right move along the row (Popover's OneControl). */
  readonly oneControl: OneControl;
}

/**
 * 🔈's row of sliders (D440 §2, amended by D768 §5): the film's, then, while another person's voice
 * plays in the Watch Together session, the one Voices ↔ Film slider, focus on the film's as it opens.
 * Up and Down step the focused slider by the volume's step, as + and − do; Left and Right move focus
 * along the row, and, past its end, close it, as they close a pop-up of one control.
 */
export function useVolumeRow(sound: PlayerSound, voice: VoiceInUse | undefined): VolumeRowState {
  const [focusedAt, setFocusedAt] = useState(0);
  const hasVoices = voice !== undefined && peopleOf(voice.snapshot).length > 0;
  const last = hasVoices ? 1 : 0;
  // The voices gone from the row: focus is on the film's slider.
  const at = Math.min(focusedAt, last);
  const step = (direction: -1 | 1): void => {
    if (at === 0) {
      stepSound(sound, direction);
      return;
    }
    setVoicesBalance(volumeAfter(voicesBalance(), direction));
  };
  return {
    focusedAt: at,
    setFocusedAt,
    hasVoices,
    oneControl: {
      up: () => {
        step(1);
      },
      down: () => {
        step(-1);
      },
      across: (direction) => {
        const next = at + direction;
        if (next < 0 || next > last) {
          return false;
        }
        setFocusedAt(next);
        return true;
      },
    },
  };
}

/**
 * The row of sliders 🔈 opens (D440 §2): the film's, marked by a film icon where the voices' follows,
 * mute under it, upright as before (SoundControls), or, where the page cannot set the film's volume,
 * the word that the phone's buttons do; then, while another person's voice plays, the Voices ↔ Film
 * slider (D768 §5), upright, Voices at its top. A finger or a mouse drags each slider. The browser's
 * focus stays on the film's mute, where it opened: the row marks the slider Up and Down move
 * (data-focused), as the one control it is.
 */
export function VolumeRow(props: {
  readonly sound: PlayerSound;
  readonly row: VolumeRowState;
  /** What the film's mark says of its slider, where not the film's volume here (FilmSlider). */
  readonly filmTitle?: string | undefined;
}): JSX.Element {
  const { sound, row } = props;
  return (
    <div className="volume-row">
      <FilmSlider
        sound={sound}
        title={props.filmTitle}
        isMarked={row.hasVoices}
        isFocused={row.focusedAt === 0}
        isFocusable={false}
      />
      {row.hasVoices ? <VoicesSlider isFocused={row.focusedAt === 1} isFocusable={false} /> : null}
    </div>
  );
}

/**
 * The slider row on a Watch Together guest's page while it casts the group's film (D440 §5): the
 * Voices ↔ Film slider (D768 §5), as 🔈's row draws it (VolumeRow). The cast's own remote has the
 * overlay's 🔈 instead, the film's level on the receiver first (D444). Not a pop-up but part of the
 * page, so the slider takes the browser's focus as any control does, a finger or a mouse dragging it.
 * Nothing while no other person's voice plays.
 */
export function RemoteVolumeRow(props: {
  readonly voice: VoiceInUse | undefined;
}): JSX.Element | null {
  const { voice } = props;
  if (voice === undefined || peopleOf(voice.snapshot).length === 0) {
    return null;
  }
  return (
    <div className="volume-row volume-row--on-the-page">
      <VoicesSlider isFocused={false} isFocusable />
    </div>
  );
}

/** Where the page cannot set the film's volume, what does: the phone's own buttons. */
function VolumeButtonsNote(): JSX.Element {
  const { t } = useTranslation();
  return <p className="volume-row__buttons">{t("together.volumeButtons")}</p>;
}

/**
 * The film's slider in a row, marked by a film icon where another's slider is beside it (the owner,
 * 2026-11-23: no icon "for the kind of volume if there's only one"), mute under it, upright (SoundControls), or,
 * where the page cannot set the film's volume, the word that the phone's buttons do. Focusable where
 * the row is part of a page; over the film, the row marks it focused instead. Its mark says what it
 * sets (title): the film's volume, or, on the cast's remote, the film's level on the receiver under
 * the TV's own (D440 §5, D444).
 */
function FilmSlider(props: {
  readonly sound: PlayerSound;
  readonly title?: string | undefined;
  /** Whether its film mark is drawn: only beside another's slider, which it tells it from. */
  readonly isMarked: boolean;
  readonly isFocused: boolean;
  readonly isFocusable: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound } = props;
  return (
    <div
      className="volume-row__slider volume-row__film"
      data-volume-slider=""
      data-focused={props.isFocused ? "" : undefined}
    >
      {props.isMarked ? (
        <span className="volume-row__mark" title={props.title ?? t("playerControls.filmVolume")}>
          <FilmStripIcon />
        </span>
      ) : null}
      <SoundControls
        sound={sound}
        isOverVideo={false}
        isUpright
        isRangeFocusable={props.isFocusable}
      />
      {sound.canSetVolume ? null : <VolumeButtonsNote />}
    </div>
  );
}

/**
 * The Voices ↔ Film slider in a row (D768 §5), upright, Voices at its top, the Watch Together mark
 * at its foot, level with the film's mute. It scales every other person's voice and never the film
 * (D768 §2). Where isFocusable, its slider takes the browser's focus.
 */
function VoicesSlider(props: {
  readonly isFocused: boolean;
  readonly isFocusable: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const balance = useVoicesBalance();
  const label = t("together.voice.balance");
  return (
    <div
      className="volume-row__slider volume-row__voices"
      data-volume-slider=""
      data-focused={props.isFocused ? "" : undefined}
    >
      <VolumeRange
        value={balance}
        most={1}
        label={label}
        isUpright
        isFocusable={props.isFocusable}
        onChange={setVoicesBalance}
      />
      <span className="volume-row__mark" title={label}>
        <TogetherIcon />
      </span>
    </div>
  );
}
