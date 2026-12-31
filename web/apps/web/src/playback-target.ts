// SPDX-License-Identifier: MPL-2.0

import type { SubtitleStyle } from "@orpheum/player";
import type { SubtitleOption } from "@orpheum/sdk/playback-picture";
import type { SoundTrack } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { RefObject } from "react";

/**
 * What a bar of player controls plays and commands (D369 §1): the bar's part of the playback target
 * (PlaybackTarget, D555 §8), the video on this page (useVideoTarget), or a film another device plays,
 * as a cast's remote commands its castee (useCasteeTarget).
 */
export interface PlayerSource {
  /**
   * Where the film stands, in ms, or where the person sent it while that seek is chosen or on its way
   * (seek-ahead.ts): a timeline's marker moves at once and stays (the owner, 2026-10-27).
   */
  readonly positionMs: number;
  /** The film's length, in ms; 0 while not known. */
  readonly durationMs: number;
  readonly isPaused: boolean;
  /** Whether it takes commands now: a remote's waits until it knows where the film is. */
  readonly isReady: boolean;
  readonly playOrPause: () => void;
  /** Seeks to positionMs: at once, or, a remote's, once its moves rest (seek-ahead.ts). */
  readonly seekTo: (positionMs: number) => void;
  /**
   * Whether its seeks and its play or pause are taken: false only for a Watch Together guest whose
   * link does not give them (CommandRightsContext); undefined, they are.
   */
  readonly canSeek?: boolean | undefined;
  readonly canPlayPause?: boolean | undefined;
  /** Whether the episode before or after may be put on: false for a guest the host did not give it. */
  readonly canNext?: boolean | undefined;
  /** The film's sound here, for a video on this page; none for a film another device plays. */
  readonly sound?: PlayerSound | undefined;
}

/** A video's sound as the bar shows and sets it. */
export interface PlayerSound {
  /** From 0 to 1. */
  readonly volume: number;
  readonly isMuted: boolean;
  /** Whether the page can set the volume: an iPhone's is its buttons' alone (idiosyncrasies.md). */
  readonly canSetVolume: boolean;
  readonly setVolume: (volume: number) => void;
  readonly setMuted: (isMuted: boolean) => void;
}

/**
 * What a person's controls play and command (D555 §8, §10): the playback target, one interface for
 * the video on this device (useVideoTarget, video-target.ts) and for the castee through the
 * session (useCasteeTarget, castee-target.ts). The bar, the timeline (TargetTimeline), the menus
 * (TargetMenus) and the cast's pad read it alone, so the one Play page can swap its target as a cast
 * starts and ends (the rework plan, phase 4). Play or pause, seeks and the film's sound are the
 * bar's part of it (PlayerSource); the menus' choices are the target's own (TargetChoices).
 */
export interface PlaybackTarget extends PlayerSource {
  /** Which device plays: this one, or its castee. */
  readonly kind: TargetKind;
  /**
   * Where the target last said its film stands, in ms, no seek chosen here counted: the video's own
   * place here, the castee's report through the session (D555 §5: nothing is anticipated). What the
   * castee's picture shows (RemotePicture, D571; the rework plan, phase 3).
   */
  readonly reportedPositionMs: number;
  /** What the menus choose over (TargetMenus, target-menus.tsx). */
  readonly choices: TargetChoices;
  /**
   * The film's audio and subtitle tracks as the target holds them (D903 §1): here mapped from the
   * page's tracks (hereTracksOf), a castee's from its report (casteeTracksOf), target-tracks.ts.
   */
  readonly tracks: TargetTracks;
}

/**
 * The film's audio and subtitle choices as a target holds them (D903 §1), in the shapes a castee
 * already reports (SoundTrack, SubtitleOption): a new value when a list, a current choice or the
 * problem changes, as the rest of the target is.
 */
export interface TargetTracks {
  /** Its audio tracks; undefined until the target says them, and then no row of them is drawn. */
  readonly audio: TargetAudio | undefined;
  /** Its subtitle tracks; undefined until the target says them. */
  readonly subtitles: TargetSubtitles | undefined;
  /** Why keeping or sending the last choice failed, in the viewer's words; undefined while nothing has. */
  readonly problem: string | undefined;
}

/** A target's audio tracks, the one playing, and the way to choose another. */
export interface TargetAudio {
  readonly tracks: readonly SoundTrack[];
  /** The track playing: here, the one chosen, else the first; a castee's, the one it last said. */
  readonly currentStreamId: number | undefined;
  readonly choose: (streamId: number, askedBy: TrackAskedBy) => void;
}

/** A target's subtitle tracks, each by its key and name, the one showing, and their timing. */
export interface TargetSubtitles {
  readonly tracks: readonly SubtitleOption[];
  /** The track showing; undefined, they are off. */
  readonly currentKey: string | undefined;
  /** Their timing, in ms, later for a positive one. */
  readonly offsetMs: number;
  /** Shows the track of key; undefined turns them off. */
  readonly choose: (key: string | undefined, askedBy: TrackAskedBy) => void;
  readonly setOffsetMs: (ms: number) => void;
  /** The style they are drawn in, here only: a castee says none. */
  readonly style?:
    | { readonly current: SubtitleStyle; readonly choose: (style: SubtitleStyle) => void }
    | undefined;
}

/** Who asked for a track (D903 §3): a menu's press, a cast's remote, or a key. */
export type TrackAskedBy = "menu" | "remote" | "keyboard";

/** The device a target plays on: this one ("here"), or the castee it passes the playing to. */
type TargetKind = "here" | "castee";

/**
 * The choices the menus make (subtitles, sound track, levelling, timing, picture), as each target
 * holds them. Here they are the film's tracks around the player's stage (PlayerTracksContext) over
 * this video; a castee's are what it says of its sound and its picture, each choice sent to it to
 * carry out as its own press (D434). A choice the castee does not say, as a Google Cast device says
 * none today, is not drawn (D555 §10).
 */
export type TargetChoices = HereChoices | CasteeChoices;

/** The choices over the video on this device: its tracks, read from PlayerTracksContext. */
interface HereChoices {
  readonly kind: "here";
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}

/** What a castee says of how it plays, and the way to send it the person's choices. */
export interface CasteeChoices {
  readonly kind: "castee";
  /** How the castee plays, its sound and its picture, as it last said; undefined until it says. */
  readonly playback: PlaybackReport | undefined;
  /** The session's connection its choices are sent over; undefined while there is none. */
  readonly connection: (CarriesSoundChoices & CarriesPictureChoices) | undefined;
  /** The film and session ⚙'s Report a problem takes the castee's playback from (D524 §2). */
  readonly report: RemoteReport | undefined;
}

/** What the remote's report takes besides the receiver's playback: the film and the session. */
export interface RemoteReport {
  /** The film the cast plays. */
  readonly fileId: number;
  /** The session the remote follows the receiver in, its group saying where the film stands. */
  readonly snapshot: TogetherSnapshot | undefined;
}
