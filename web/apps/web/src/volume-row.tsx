// SPDX-License-Identifier: MPL-2.0

import "./volume-row.css";
import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { rowAttribute } from "./focus-engine.ts";
import { FilmStripIcon, TogetherIcon } from "./icons.tsx";
import { ListEntry } from "./list-box.tsx";
import type { PlayerSound } from "./playback-target.ts";
import { SoundControls } from "./player-controls.tsx";
import { peopleOf } from "./session-voice.ts";
import type { VoiceInUse } from "./use-voice.ts";
import { setVoicesBalance, useVoicesBalance } from "./voices-balance.ts";
import { VolumeRange } from "./volume-range.tsx";

/** What makes a row of 🔊 one stop whose Left and Right move along it (focus-engine.ts). */
const focusRow = { [rowAttribute]: "" } as const;

/**
 * 🔊's volume at its top (D440 §2, D768 §5, D774 §8), each slider lying across as the rest of its
 * list does: the film's row, mute then its slider, or, where the page cannot set the film's volume,
 * the word that the phone's buttons do; then, while another person's voice plays in the Watch
 * Together session, the Voices ↔ Film row, Voices at its end. Each row is one stop of the d-pad
 * (rowAttribute): Right from mute goes to the slider, whose Left and Right set it (ui.md §3, §5), as
 * a finger or a mouse drags it. Pressing mute keeps 🔊 open (ListEntry's isKeptOpen).
 */
export function VolumeEntries(props: {
  readonly sound: PlayerSound;
  readonly voice: VoiceInUse | undefined;
  /** What the film's mark says of its slider, where not the film's volume here (FilmSlider). */
  readonly filmTitle?: string | undefined;
}): JSX.Element {
  const { voice } = props;
  const hasVoices = voice !== undefined && peopleOf(voice.snapshot).length > 0;
  return (
    <>
      <ListEntry isKeptOpen>
        <FilmSlider sound={props.sound} title={props.filmTitle} isMarked={hasVoices} />
      </ListEntry>
      {hasVoices ? (
        <ListEntry isKeptOpen>
          <VoicesSlider isUpright={false} />
        </ListEntry>
      ) : null}
    </>
  );
}

/**
 * The slider on a Watch Together guest's page while it casts the group's film (D440 §5): the
 * Voices ↔ Film slider (D768 §5), upright, as a column of the page. The cast's own remote has the
 * overlay's 🔊 instead, the film's level on the receiver first (D444). Not a pop-up but part of the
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
      <VoicesSlider isUpright />
    </div>
  );
}

/** Where the page cannot set the film's volume, what does: the phone's own buttons. */
function VolumeButtonsNote(): JSX.Element {
  const { t } = useTranslation();
  return <p className="volume-row__buttons">{t("together.volumeButtons")}</p>;
}

/**
 * The film's row, marked by a film icon where the voices' row follows it (the owner, 2026-11-23: no
 * icon "for the kind of volume if there's only one"): mute, then its slider (SoundControls), or,
 * where the page cannot set the film's volume, the word that the phone's buttons do in its place.
 * Its mark says what it sets (title): the film's volume, or, on the cast's remote, the film's level
 * on the receiver under the TV's own (D440 §5, D444).
 */
function FilmSlider(props: {
  readonly sound: PlayerSound;
  readonly title?: string | undefined;
  /** Whether its film mark is drawn: only above another's slider, which it tells it from. */
  readonly isMarked: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound } = props;
  return (
    <div className="volume-row volume-row__film" data-volume-slider="" {...focusRow}>
      {props.isMarked ? (
        <span className="volume-row__mark" title={props.title ?? t("playerControls.filmVolume")}>
          <FilmStripIcon />
        </span>
      ) : null}
      <SoundControls sound={sound} isOverVideo={false} />
      {sound.canSetVolume ? null : <VolumeButtonsNote />}
    </div>
  );
}

/**
 * The Voices ↔ Film slider (D768 §5), the Watch Together mark before it, its slider in line with the
 * film's: across in 🔊, Voices at its end; upright on a guest's page (isUpright), Voices at its top,
 * the mark at its foot. It scales every other person's voice and never the film (D768 §2).
 */
function VoicesSlider(props: { readonly isUpright: boolean }): JSX.Element {
  const { t } = useTranslation();
  const balance = useVoicesBalance();
  const label = t("together.voice.balance");
  const mark = (
    <span className="volume-row__mark" title={label}>
      <TogetherIcon />
    </span>
  );
  const range = (
    <VolumeRange
      value={balance}
      most={1}
      label={label}
      isUpright={props.isUpright}
      onChange={setVoicesBalance}
    />
  );
  return props.isUpright ? (
    <div className="volume-row__voices volume-row__voices--upright" data-volume-slider="">
      {range}
      {mark}
    </div>
  ) : (
    <div className="volume-row volume-row__voices" data-volume-slider="" {...focusRow}>
      {mark}
      {range}
    </div>
  );
}
