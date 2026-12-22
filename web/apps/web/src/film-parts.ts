// SPDX-License-Identifier: MPL-2.0

/**
 * What a page knows of the film playing, which film-player.tsx gives what it composes around the
 * video, and where a stalled player moved to a lower quality.
 */

import type { PlayedLevel, LinkWaitWatch, PlayingSound, SoundChoiceCause } from "@orpheum/player";
import type { CannotKeepUp } from "@orpheum/sdk/together";
import type { RefObject } from "react";
import type { LadderOffer } from "./moving-down.ts";
import type { SoundLevel } from "./level-gain.ts";

/**
 * What a page knows of the film playing, given to what it composes around the video: the video, the
 * link's speed as the playback measures it, and the way it plays: a chunked one's quality and
 * where it started; none for the original.
 */
export interface FilmParts {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** The link's speed as the playback measures it, undefined until it can say (D247 §1). */
  readonly readLinkKbps: () => number | undefined;
  /** What failed, in the viewer's words; undefined while nothing has. */
  readonly failure: string | undefined;
  readonly ladder?:
    | {
        readonly offer: LadderOffer;
        /** Where on the film it started, in ms. */
        readonly positionMs: number;
        readonly playing: PlayedLevel | undefined;
        /** Even its lowest quality's word that it cannot keep up (D247 §8). */
        readonly cannotKeepUp: CannotKeepUp | undefined;
        /** Whether its buffer is full (ChunkedPlayback.isAheadFull, @orpheum/player; D501 §1). */
        readonly isAheadFull: () => boolean;
        /**
         * Whether it loads its lowest quality (ChunkedPlayback.isAtLowestRung, @orpheum/player;
         * D506 §3); never before its player is made.
         */
        readonly isAtLowestRung: () => boolean;
        /**
         * The peak rate, in kbit/s, of the quality it loads (ChunkedPlayback.settledAtBitsPerSecond,
         * @orpheum/player); undefined before its player is made, or where the browser chooses itself.
         */
        readonly loadingKbps: () => number | undefined;
        /**
         * Watches a wait for data over the chunks it waits on, for the spinner's bar
         * (ChunkedPlayback.watchLinkWait, @orpheum/player); undefined before its player is made.
         */
        readonly watchLinkWait: () => LinkWaitWatch | undefined;
        /**
         * The sound playing, on a film's ladder whose sounds its tracks name; undefined on a ladder a
         * stalled player moved to, whose sounds no decision named.
         */
        readonly sound: PlayingSound | undefined;
        /**
         * The level of the sound heard, its own track's as the decision's tracks say it, changed
         * once a sound switched to in place is heard, never as it is chosen; undefined on a ladder a
         * stalled player moved to, whose sounds no decision named.
         */
        readonly heardLevel: SoundLevel | undefined;
        /**
         * Plays another of the ladder's sounds, for cause, the boost turned on or off or another
         * track chosen, as the next of its playbacks starts with: for the boost the sound loaded plays
         * on until the other's chunk at the playhead has loaded, and another track cuts in at once
         * (keepAudioRendition, @orpheum/player; D400). Returns
         * whether it switches in place: not where the ladder names no such sound, or its player is
         * the element's own HLS, which chooses its own tracks; the page then asks again.
         */
        readonly playSound: (sound: PlayingSound, cause: SoundChoiceCause) => boolean;
      }
    | undefined;
}

/** Where a stalled player moved to a lower quality (D247 §2), for its playback alone. */
export interface MovedDown {
  readonly mediaToken: string;
  readonly offer: LadderOffer;
  readonly positionMs: number;
  /**
   * The audio track the original played as the player moved, by its place, as its element said
   * (ownTrackPlaying): the one told the server as it was chosen, which its lower quality starts with;
   * undefined, the decision's starting one.
   */
  readonly audioTrackIndex?: number | undefined;
}
