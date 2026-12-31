// SPDX-License-Identifier: MPL-2.0

import type { CastState } from "./cast-state.ts";
import type { PictureChoice } from "./playback-picture.ts";
import type { SoundChoice } from "./playback-sound.ts";
import type {
  CannotKeepUp,
  DeviceRole,
  PlaybackReport,
  Standing,
  VoiceSignal,
} from "./together.ts";

// What a Watch Together connection can do beside following the group (TogetherConnection), each
// apart, as only some of its users need it: kept here, out of together-connection.ts, which holds
// the connection itself.

/**
 * A connection that carries voice signalling between this device and another of the session's
 * (D193 §4), which the server relays to the device named.
 */
export interface RelaysVoiceSignals {
  /** Sends signal to the device toDeviceId; dropped while not connected. */
  readonly sendVoiceSignal: (toDeviceId: number, signal: VoiceSignal) => void;
  /** Calls listener with each signal another device sends this one; returns the unsubscribing. */
  readonly subscribeToVoiceSignals: (
    listener: (fromDeviceId: number, signal: VoiceSignal) => void,
  ) => () => void;
}

/**
 * A connection that carries a person's choices of what their film shows, its subtitles and its own
 * file (playback-picture.ts), from a cast's remote to their devices that play it, which carry each
 * out as their own press, as it carries the sound's (CarriesSoundChoices; D440 §5).
 */
export interface CarriesPictureChoices {
  /** Sends choice to the person's devices that play the film; dropped while not connected. */
  readonly choosePicture: (choice: PictureChoice) => void;
  /** Calls listener with each choice made on another of the person's devices; returns the unsubscribing. */
  readonly subscribeToPictureChoices: (listener: (choice: PictureChoice) => void) => () => void;
}

/**
 * A connection that carries a person's choices of their film's sound from a device of theirs with no
 * player, a cast's remote, to their devices that play it, which carry each out as their own press
 * (playback-sound.ts); the server relays them to the person's own devices alone.
 */
export interface CarriesSoundChoices {
  /** Sends choice to the person's devices that play the film; dropped while not connected. */
  readonly chooseSound: (choice: SoundChoice) => void;
  /** Calls listener with each choice made on another of the person's devices; returns the unsubscribing. */
  readonly subscribeToSoundChoices: (listener: (choice: SoundChoice) => void) => () => void;
}

/**
 * A connection that can say how its device plays the film and how it sounds alone, with no player
 * state: a cast's receiver says it in the cast's session while it leads its person's Watch Together
 * session as their player and is only a panel in the cast's (D364 §11), so the cast's remote works
 * it there whatever else it is in (the owner, 2026-11-06: "It shouldn't be watch together's business
 * at all which TV has what offset or playback characteristics").
 */
export interface TellsPlaybackAlone {
  /** Names where the playback is read from, or that there is none to say (undefined). */
  readonly setPlayback: (read: (() => PlaybackReport | undefined) | undefined) => void;
  /**
   * Says the playback as read now, where it differs from the last said: on every change of it, and
   * again at each welcome; the core keeps the last (D905 §4).
   */
  readonly reportPlayback: () => void;
}

/**
 * A connection that can tell the group its player cannot keep up (D247 §8): apart from
 * TogetherConnection, which a group's follower needs, as only the page that plays the chunked
 * quality knows.
 */
export interface TellsCannotKeepUp {
  /**
   * Says, from now on, that even this device's lowest quality is beyond its link, or that it
   * keeps up again (undefined), which everyone in the session is told.
   */
  readonly setCannotKeepUp: (cannotKeepUp: CannotKeepUp | undefined) => void;
}

/**
 * A connection that can tell the session what its page waits on before its film can play, its
 * person's speakers or a tap, which everyone's roster shows (Standing): apart from
 * TogetherConnection, as only a viewer's page asks either.
 */
export interface TellsStanding {
  /** Says, from now on, what the page waits on; "" once it waits on nothing. */
  readonly setStanding: (standing: Standing) => void;
}

/**
 * A connection that can tell a cast's session what state the cast is in on its castee (D555 §4),
 * which the cast's remote is shown: apart from TogetherConnection, as only a castee says it.
 */
export interface TellsCastState {
  /** Says, from now on, what state the cast is in, again at each welcome. */
  readonly setCastState: (state: CastState) => void;
  /**
   * Has each hello from now on, the next socket's on, say credential: a newer one of the same
   * membership, as the core hands its cast again by a credential of its own each time. The hub keeps
   * only a cast's newest few (castCredentialsKept), so a socket coming back by the first would be
   * refused after enough hands. The socket open now goes on as it is.
   */
  readonly sayHelloBy: (credential: string) => void;
}

/**
 * A connection whose part can change as it goes (D759): a page holds one connection per membership, whose
 * role is what the page does now, a player mounting on it or leaving it, and whose state interval is
 * the shortest any of its readers asks for. The server changes the device's role in place.
 */
export interface ChangesItsPart {
  /**
   * Fulfils role from now on: says it at once while connected, with whether it can set its player's
   * rate, and in each hello after; nothing when it is the role already.
   */
  readonly setRole: (role: DeviceRole) => void;
  /** Says where it is each everyMs when nothing changes, from now on (stateEveryMs when undefined). */
  readonly setStateEveryMs: (everyMs: number | undefined) => void;
}
