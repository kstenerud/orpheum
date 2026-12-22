// SPDX-License-Identifier: MPL-2.0

import "./sound-menu.css";
import "./play-words.ts";

import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { FileSoundOffsetEntries } from "./file-sound-offset.tsx";
import { ListEntry, ListNote } from "./list-box.tsx";
import { ValueChooser } from "./route-chooser.tsx";
import { StatusNote } from "./status-note.tsx";
import { BoostBox } from "./sound.tsx";
import type { FileOffsetOf } from "./sound-delay.tsx";
import { soundRangeModes, type SoundRangeModeState } from "./own-sound-keeping.ts";
import type { PlayerTracks } from "./player-tracks-context.ts";

/** What 🔊's file timing starts from, where the page plays a film of its own (D537). */
export interface SoundMenuTiming {
  /** The device's offset the playback started with, which plays with the file's. */
  readonly deviceInitialMs: number;
  /** The file playing and its offset as the playback started; undefined where not given. */
  readonly file: FileOffsetOf | undefined;
}

/** What of 🔊's Sound rows a player has (soundRowsOf), each undefined where it has none. */
export interface SoundRowsShown {
  readonly boost: PlayerTracks["boost"];
  readonly soundRangeMode: PlayerTracks["soundRangeMode"];
  /** The file's timing, an admin's alone (D754 §3). */
  readonly fileTiming:
    { readonly deviceInitialMs: number; readonly file: FileOffsetOf } | undefined;
}

/**
 * The Sound rows a player has for 🔊 (D774 §8), undefined where it has none, so 🔊 is not drawn
 * empty (D774 §12; the owner, 2026-11-26: "visible only when it makes sense"): the dialogue boost
 * where the sound offers it, the device's dynamic ranges, and the file's timing, shown to an admin
 * alone where the page gives one (D754 §3).
 */
export function soundRowsOf(
  tracks: PlayerTracks,
  isAdmin: boolean,
  timing: SoundMenuTiming | undefined,
): SoundRowsShown | undefined {
  const { boost, soundRangeMode } = tracks;
  const file = timing?.file;
  const fileTiming =
    isAdmin && timing !== undefined && file !== undefined
      ? { deviceInitialMs: timing.deviceInitialMs, file }
      : undefined;
  return boost === undefined && soundRangeMode === undefined && fileTiming === undefined
    ? undefined
    : { boost, soundRangeMode, fileTiming };
}

/**
 * 🔊's Sound rows (R61, D754 §2, D774 §8), under its volume: Dialogue boost, where the sound offers
 * it; Dynamic range, the device's ranges (D336 §5, D598); and, under Sound timing, This file, every
 * person's for the file, an admin's alone to set (D754 §3, file-sound-offset.tsx). Levelling is
 * always on, no switch (D754 §2), and the device's own timing is This device's Audio delay (R62),
 * not the player's.
 */
export function SoundRows(props: {
  readonly rows: SoundRowsShown;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}): JSX.Element {
  const { boost, soundRangeMode, fileTiming } = props.rows;
  return (
    <>
      {boost === undefined ? null : (
        <ListEntry>
          <BoostBox state={boost} />
        </ListEntry>
      )}
      {soundRangeMode === undefined ? null : <SoundRangeModeEntries state={soundRangeMode} />}
      {fileTiming === undefined ? null : (
        <>
          <SoundTimingHeading />
          <FileSoundOffsetEntries
            videoRef={props.videoRef}
            file={fileTiming.file}
            deviceInitialMs={fileTiming.deviceInitialMs}
          />
        </>
      )}
    </>
  );
}

/**
 * 🔊's Dynamic range (D336 §2, §5, D774 §8): a drop-down of the ranges beside its name, the device's
 * own the one it shows (the owner, 2026-12-22: "The dynamic range should be a drop down"), and what
 * failed in keeping the last one chosen; a cast's remote's too, over its receiver's range (D598 §3).
 * Opening it and choosing in it leave 🔊 open: its own list closes at a choice, as any drop-down's.
 */
export function SoundRangeModeEntries(props: { readonly state: SoundRangeModeState }): JSX.Element {
  const { t } = useTranslation();
  const { current, choose, problem } = props.state;
  return (
    <>
      <ListEntry isKeptOpen isInsetAsChoices>
        <ValueChooser
          fieldLabel={t("play.soundRangeMode.menu")}
          choices={soundRangeModes.map((soundRangeMode) => ({
            value: soundRangeMode,
            label: t(`play.soundRangeMode.${soundRangeMode}`),
          }))}
          current={current}
          onChoose={choose}
        />
      </ListEntry>
      {problem === undefined ? null : (
        <ListNote>
          <StatusNote told={{ kind: "problem", text: problem }} />
        </ListNote>
      )}
    </>
  );
}

/** 🔊's Sound timing heading, over the timings that follow it. */
export function SoundTimingHeading(): JSX.Element {
  const { t } = useTranslation();
  return <SoundHeading text={t("play.soundOffset.timing")} />;
}

/** A heading of 🔊's list, over the rows that follow it: a muted label, not a choice. */
function SoundHeading(props: { readonly text: string }): JSX.Element {
  return (
    <ListNote>
      <span className="sound-menu__heading">{props.text}</span>
    </ListNote>
  );
}
