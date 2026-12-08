// SPDX-License-Identifier: MPL-2.0

/**
 * The film's tracks and sound as they stand, and the ways to change them, as the page's parts read
 * them under the film (player-tracks.tsx provides them).
 */

import { createContext, type Context } from "react";
import type { FileWait } from "./file-waits.ts";
import type { SoundLevel } from "./level-gain.ts";
import type { SubtitleChoice } from "./subtitle-choice.ts";
import type { AudioChoice } from "./audio-track.ts";
import type { OwnChoiceState, SoundRangeState } from "./own-sound-keeping.ts";

/** The film's tracks and sound as they stand, and the ways to change them. */
export interface PlayerTracks {
  readonly subtitles: SubtitleChoice;
  readonly audio: AudioChoice;
  /** Levelling, undefined where it is no one's own choice to keep: a Watch Together guest's (D471). */
  readonly levelling?: OwnChoiceState | undefined;
  /** The sound playing now, which levelling levels, taken up once it is measured as it plays. */
  readonly level: SoundLevel;
  /** How long measuring the sound playing will take, while it is not measured. */
  readonly measuring: FileWait | undefined;
  /** The dialogue boost, undefined where the sound playing has no boost to offer. */
  readonly boost: OwnChoiceState | undefined;
  /**
   * The range this device plays sound at (D336 §2, §5), undefined where the page offers none: the
   * Play page's own film offers it, its sound made at the range its device keeps, and a Watch
   * Together guest's film, at the range their GuestSoundKeeper keeps (D598 §2).
   */
  readonly soundRange?: SoundRangeState | undefined;
  /**
   * Where the page plays no film of its own, a Watch Together guest's, the device's sound offset its
   * timing starts from, which the Sound menu's This device sets; undefined where the page's ways give
   * the timing (PlayerMenusWays), or none.
   */
  readonly deviceTimingMs?: number | undefined;
}

/** The film's tracks, for what the page draws over or under it; undefined outside a film. */
export const PlayerTracksContext: Context<PlayerTracks | undefined> = createContext<
  PlayerTracks | undefined
>(undefined);
