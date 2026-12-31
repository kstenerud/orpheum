// SPDX-License-Identifier: MPL-2.0

import {
  chooseSoundInPlace,
  gainAfterVolume,
  ladderAudioRenditionIndex,
  ladderStartingAudio,
  playTrackChosen,
  seekWhereItPlays,
  soundChoiceCause,
  soundOffset,
  type Gain,
  type PlayingSound,
  type SoundAskedBy,
  type SoundChoiceCause,
  type SoundOffset,
  type SwitchesSound,
} from "@orpheum/player";
import type { components } from "@orpheum/sdk/gen/api";
import type { PlaybackSound, PlayerSoundRangeMode, SoundChoice } from "@orpheum/sdk/playback-sound";
import type { RemotesPanel } from "@orpheum/sdk/receiver-panels";

import type { SystemVolume } from "./caf.ts";

/** What the core decides for a film the receiver plays, as far as its sound goes; an older core's may lack parts. */
export type SoundDecision = Partial<
  Pick<
    components["schemas"]["StartPlaybackOutputBody"],
    "audioTracks" | "preferences" | "startingAudioStreamId" | "tracks"
  >
>;

/** One of the ladder's sounds, as the decision names it. */
type LadderSound = components["schemas"]["SoundTrackBody"];

/** The audio track a film starts with: the core's choice, else the ladder's first. */
function startingTrackOf(decision: SoundDecision): number {
  const starting = (decision.audioTracks ?? []).find(
    (track) => track.streamId === decision.startingAudioStreamId,
  );
  const first = (decision.tracks?.sounds ?? []).find((each) => !each.isOriginal);
  return starting?.audioTrackIndex ?? first?.audioTrackIndex ?? 0;
}

/**
 * What a receiver's panel works with: the video and the log. No way to the core's
 * routes of the person: a Chromecast is a guest receiver, refused them (D465 §2), and the sender
 * keeps each choice its remote sends (the web app's cast-remote-keep.ts).
 */
export interface PanelWays {
  readonly video: HTMLVideoElement;
  readonly note: (line: string) => void;
}

/** What the sound panel works with besides: the Cast device's own volume, undefined off a Cast device. */
export interface SoundWays extends PanelWays {
  readonly volume?: SystemVolume | undefined;
  /**
   * Asks for the film again, where it plays, at the range the sender has kept for this device
   * (D598 §3); the range is not offered where it is not given.
   */
  readonly askAgainAtRange?: ((range: PlayerSoundRangeMode) => void) | undefined;
}

/** Web Audio's parts of the sound panel, a test's stand-ins where given. */
export interface SoundAudio {
  /** The level after the video's volume. */
  readonly gainOf?: ((video: HTMLVideoElement) => Gain) | undefined;
  /** The sound's move from the picture. */
  readonly offsetOf?: ((video: HTMLVideoElement) => SoundOffset) | undefined;
}

/**
 * The Chromecast's sound as its cast's remote works it (D434, D555 §3), as a browser receiver's Sound
 * menu is worked (the web app's sound-panel.ts): its audio track among the file's own where the
 * ladder has a mix of each, switched in place; the dialogue boost where the track has a boosted mix
 * (D222, D336); levelling (D226 §4), always on (D754 §2), by a gain after the volume only once the sound needs one, so a
 * film played as the core levelled it goes through no Web Audio; and how far the device moves its
 * sound from its picture, for this film alone, as the receiver keeps nothing (its README). Each
 * choice of the person's is kept for them by the sender, as the Play page keeps it, this guest receiver refused the person's routes (D465 §2). Its film's
 * channel is the Cast device's own volume (caf.ts's SystemVolume), the one volume the film is heard
 * at here: said as CAF says it, again at each change, the TV's remote's too, and set as the remote
 * chooses (D557 §5), as the sender's own Cast session could not be relied on to set it
 * (docs/contributors/idiosyncrasies.md); it lasts as the device keeps it. The device's dynamic
 * range, the core's for it,
 * is said, and a range chosen, kept for the device by the sender before the choice comes, asks for
 * the film again at it, as the Play page's Dynamic range does (D598 §3).
 */
export class ReceiverSoundPanel implements RemotesPanel<SoundChoice> {
  private readonly listeners = new Set<() => void>();
  /** The ladder sound playing, or to start on: its track and whether boosted. */
  private playing: PlayingSound;
  /**
   * The boost as the person left it, kept across a track with no boosted mix, so a switch to one and
   * back plays the boosted mix again where the boost was on (the owner, 2026-12-31).
   */
  private isBoostOn: boolean;
  private soundOffsetMs = 0;
  private playback: SwitchesSound | undefined;
  private gain: Gain | undefined;
  private offset: SoundOffset | undefined;
  /** Stops hearing the device's volume, heard while anything listens. */
  private unhearVolume: (() => void) | undefined;

  constructor(
    private readonly decision: SoundDecision,
    private readonly ways: SoundWays,
    private readonly audio: SoundAudio = {},
  ) {
    const audioTrackIndex = startingTrackOf(decision);
    this.isBoostOn = decision.preferences?.isDialogueBoostOn === true;
    const isBoosted = this.isBoostOn && this.renditionOf(audioTrackIndex, true) !== undefined;
    this.playing = { audioTrackIndex, isBoosted };
  }

  /** How the player starts the film's sound: on the boosted mix where the boost is on, else its default. */
  startingSound(): { readonly startAudioRenditionIndex?: number } {
    const index = ladderStartingAudio(this.decision.tracks, this.playing);
    return index === undefined ? {} : { startAudioRenditionIndex: index };
  }

  /** Has the panel switch playback's sound, the film started; its level set as its sound needs. */
  plays(playback: SwitchesSound): void {
    this.playback = playback;
    this.level();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.unhearVolume ??= this.ways.volume?.onChange(() => {
      this.told();
    });
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.unhearVolume?.();
        this.unhearVolume = undefined;
      }
    };
  };

  /** How the film sounds now, as its remote shows it; undefined for a film with no ladder sound. */
  readonly read = (): PlaybackSound | undefined => {
    const { audioTrackIndex, isBoosted } = this.playing;
    if (this.renditionOf(audioTrackIndex, isBoosted) === undefined) {
      return undefined;
    }
    const track = (this.decision.audioTracks ?? []).find(
      (each) => each.audioTrackIndex === audioTrackIndex,
    );
    const canBoost = this.renditionOf(audioTrackIndex, true) !== undefined;
    const volume = this.ways.volume?.read();
    const range = this.decision.preferences?.soundRangeMode;
    return {
      ...(canBoost ? { isBoostOn: isBoosted } : {}),
      ...(range === undefined || this.ways.askAgainAtRange === undefined
        ? {}
        : { soundRangeMode: range }),
      ...(track === undefined ? {} : { audioStreamId: track.streamId }),
      soundOffsetMs: this.soundOffsetMs,
      ...(volume === undefined
        ? {}
        : { channels: [{ channel: "film", level: volume.level, isMuted: volume.isMuted }] }),
    };
  };

  readonly choose = (choice: SoundChoice): void => {
    switch (choice.kind) {
      case "audioTrack":
        this.chooseTrack(choice.streamId);
        return;
      case "boost":
        this.chooseBoost(choice.isOn);
        return;
      case "soundOffset":
        this.chooseOffset(choice.ms);
        return;
      case "channel":
        this.chooseVolume(choice.level, choice.isMuted);
        return;
      case "soundRangeMode":
        this.chooseRange(choice.mode);
        return;
    }
  };

  /** Asks for the film again at a range other than the one it plays at (D598 §3). */
  private chooseRange(range: PlayerSoundRangeMode): void {
    if (range === this.decision.preferences?.soundRangeMode) {
      return;
    }
    this.ways.note(`asking for the film again at the range ${range}`);
    this.ways.askAgainAtRange?.(range);
  }

  /** Sets the device's volume as chosen, each part only where it changes; CAF tells the change. */
  private chooseVolume(level: number, isMuted: boolean): void {
    const { volume } = this.ways;
    const now = volume?.read();
    if (volume === undefined || now === undefined) {
      return;
    }
    if (level !== now.level) {
      volume.setLevel(level);
    }
    if (isMuted !== now.isMuted) {
      volume.setMuted(isMuted);
    }
  }

  private chooseOffset(ms: number): void {
    this.soundOffsetMs = ms;
    this.offset ??= (this.audio.offsetOf ?? soundOffset)(this.ways.video);
    this.offset.setMs(ms);
    this.told();
  }

  /** Turns the boost on or off, the track playing's boosted or standard mix switched to in place. */
  private chooseBoost(isOn: boolean): void {
    const boosted = { audioTrackIndex: this.playing.audioTrackIndex, isBoosted: isOn };
    if (this.playSound(boosted, soundChoiceCause(boosted))) {
      this.isBoostOn = isOn;
    }
  }

  /**
   * Plays another of the film's tracks, its boosted mix where the person's boost is on and it has one, as the
   * player chooses it (playTrackChosen); where the player cannot switch in place, the film plays on
   * as it is, the receiver asking for nothing again.
   */
  private chooseTrack(streamId: number): void {
    const track = (this.decision.audioTracks ?? []).find((each) => each.streamId === streamId);
    if (track === undefined || track.audioTrackIndex === this.playing.audioTrackIndex) {
      return; // the track playing chosen again does nothing (D903 §3, D905 §6)
    }
    const { audioTrackIndex } = track;
    const { tracks } = this.decision;
    playTrackChosen(
      { audioTrackIndex, isBoostOn: this.isBoostOn, tracks, askedBy: "remote" },
      { playSound: this.playSound, askAgain: playsOn },
    );
  }

  /**
   * Plays sound in place, levelled once it is heard, and another track sought where it plays then, as
   * a Chromecast's decoder plays on the old one otherwise (seekWhereItPlays), where the ladder has it and the player can
   * switch in place (chooseSoundInPlace); whether it did. The sound playing is the chosen one only
   * where it did.
   */
  private readonly playSound = (
    sound: PlayingSound,
    cause: SoundChoiceCause,
    askedBy?: SoundAskedBy,
  ): boolean => {
    const was = this.playing;
    this.playing = sound; // as it is heard, the level is the chosen sound's
    const index = ladderAudioRenditionIndex(this.decision.tracks, sound);
    const isInPlace = chooseSoundInPlace(this.playback, index, {
      cause,
      askedBy,
      heard: () => {
        this.level();
        if (cause === "trackChosen") {
          seekWhereItPlays(this.ways.video, this.ways.note);
        }
      },
    });
    if (!isInPlace) {
      this.playing = was;
      return false;
    }
    this.told();
    return true;
  };

  /** The ladder's rendition of the track's mix, by its place in the master playlist. */
  private renditionOf(audioTrackIndex: number, isBoosted: boolean): number | undefined {
    return ladderAudioRenditionIndex(this.decision.tracks, { audioTrackIndex, isBoosted });
  }

  /**
   * Sets the gain the sound playing needs (D226 §4), as the Play page's level-gain.ts does: the
   * sound's levelling where it is measured, less what its chunks carry already; a gain made only once one
   * is needed.
   */
  private level(): void {
    const sound = this.soundPlaying();
    if (sound === undefined) {
      return;
    }
    const { levelling, carriedGainDb } = sound;
    const wantedDb = levelling.isMeasured ? levelling.gainDb : 0;
    const db = wantedDb - carriedGainDb;
    if (db === 0 && this.gain === undefined) {
      return;
    }
    this.gain ??= (this.audio.gainOf ?? gainAfterVolume)(this.ways.video);
    this.gain.setDb(db);
  }

  /** The ladder's sound playing now, as the decision names it. */
  private soundPlaying(): LadderSound | undefined {
    const index = ladderAudioRenditionIndex(this.decision.tracks, this.playing);
    return index === undefined ? undefined : this.decision.tracks?.sounds?.[index];
  }

  private told(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

/** What a receiver does where a track chosen cannot play in place: nothing, the film playing on. */
function playsOn(): void {
  // A receiver keeps the film it was given; its sender asks for another (D434).
}
