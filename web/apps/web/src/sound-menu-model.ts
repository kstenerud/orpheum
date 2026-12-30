// SPDX-License-Identifier: MPL-2.0

/** What sound-menu.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./play-words.ts";
import type { FileOffsetOf } from "./sound-delay-hooks.ts";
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
