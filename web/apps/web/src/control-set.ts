// SPDX-License-Identifier: MPL-2.0

/*
 * The one place that decides which playback controls show (R90, D752; components.md's ControlSet):
 * for what plays (a film, an episode or music), where it stands in its queue, what this person may
 * do and the surface drawing it, the controls in order. The bar, the pad and the overlay each draw
 * a view of it; nothing else decides which buttons show.
 */

import type { PlaybackRights } from "@orpheum/sdk/together";

import type { PlayerControl, SequenceMoves } from "./player-control.ts";
import type { PlayerSource } from "./playback-target.ts";

/** A control a surface may draw. */
export type Control =
  | "up"
  | "previous"
  | "seekBack"
  | "play"
  | "seekForward"
  | "next"
  | "volume"
  | "sound"
  | "subtitles"
  | "audio"
  | "more"
  | "fullScreen";

/** What plays: a film alone, an episode of a series, or a track of music. */
export type MediaKind = "film" | "episode" | "music";

/**
 * The surface drawing the controls: the bar on a computer, the bar on a phone, the remote's pad,
 * or the overlay over the picture.
 */
export type ControlForm = "desktopBar" | "phoneBar" | "pad" | "overlay";

/** What the overlay's own buttons depend on, beside the playback controls (D407 §2, D440, D538 §8). */
export interface OverlayDevice {
  readonly isTelevision: boolean;
  readonly isTouch: boolean;
  readonly isVolumeSettable: boolean;
  /** Whether a Watch Together session's voices play here with the film, so there is a mix to set. */
  readonly hasVoicesToMix: boolean;
  /** Whether the page is a cast's receiver, which has no way up and no menus (D407 §12). */
  readonly isReceiver: boolean;
  /**
   * Whether this device's film plays on another screen, a cast a receiver has taken: this screen is
   * then the remote, and has no full screen (R55).
   */
  readonly isCasting: boolean;
}

/** Where what plays stands: what it is, and whether its queue has one before it and one after. */
export interface QueuePlace {
  readonly kind: MediaKind;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
}

/** What decides the controls. */
export interface ControlSetOf extends QueuePlace {
  /** What this person may do: everything for a host or someone alone; a guest, what the host gave. */
  readonly rights: PlaybackRights;
  readonly form: ControlForm;
  /** Whether the screen it plays on reports a level, which the pad's volume row sets (R43). */
  readonly hasLevel: boolean;
  /** The overlay's device, which the overlay reads alone; a computer's where not given. */
  readonly device?: OverlayDevice | undefined;
}

/**
 * The controls shown, in order. Pause on every surface; next while the queue has one (R11); a
 * control this person may not use is not shown at all, never greyed (R24, R45): a guest without
 * control keeps the volume and the timeline, which is not a control here.
 *
 * - The bar, a computer's and a phone's alike: previous, pause and next within a queue, pause alone
 *   for a film; no steps (D766 §2, B6).
 * - The pad: every control, previous and next only within a queue, the volume where the screen
 *   reports a level (R43).
 * - The overlay: its way up, previous and next within a queue, the steps and pause, then 🔊's
 *   volume and Sound, the menus and full screen as the device has them (D407 §2, D440, D774 §12).
 */
export function controlSet(of: ControlSetOf): readonly Control[] {
  const shows = { ...transportOf(of), ...formsOwn(of) };
  return orderOf(of.form).filter((control) => shows[control] === true);
}

/** Which controls show on every surface: pause, the steps, previous and next (R11, R24). */
function transportOf(of: ControlSetOf): Partial<Record<Control, boolean>> {
  const { kind, rights } = of;
  const isInQueue = kind !== "film";
  return {
    previous: isInQueue && of.hasPrevious && rights.canNext,
    seekBack: rights.canSeek,
    play: rights.canPlayPause,
    seekForward: rights.canSeek,
    next: isInQueue && of.hasNext && rights.canNext,
  };
}

/** What a surface changes of the transport, and its own controls. */
function formsOwn(of: ControlSetOf): Partial<Record<Control, boolean>> {
  switch (of.form) {
    case "desktopBar":
    case "phoneBar":
      return { seekBack: false, seekForward: false };
    case "pad":
      return { volume: of.hasLevel };
    case "overlay":
      return overlayExtras(of.device ?? computer);
  }
}

/** A computer's screen, with no touch, where the page sets the volume, alone. */
const computer: OverlayDevice = {
  isTelevision: false,
  isTouch: false,
  isVolumeSettable: true,
  hasVoicesToMix: false,
  isReceiver: false,
  isCasting: false,
};

/** Where what moves holds stands: an episode where it has moves, else a film; music plays nowhere yet. */
export function placeOf(moves: SequenceMoves | undefined): QueuePlace {
  return {
    kind: moves === undefined ? "film" : "episode",
    hasPrevious: moves?.previous !== undefined,
    hasNext: moves?.next !== undefined,
  };
}

/**
 * What this person may do with source: a Watch Together guest's rights come with it, the next and
 * previous episode's too, as the host gave them (GuestsCommands, together-guest-controls.tsx); every
 * right where it says none.
 */
export function rightsOf(
  source: Pick<PlayerSource, "canSeek" | "canPlayPause" | "canNext">,
): PlaybackRights {
  return {
    canPlayPause: source.canPlayPause !== false,
    canSeek: source.canSeek !== false,
    canNext: source.canNext !== false,
  };
}

/**
 * The player's bar's buttons among the controls shown, which PlayerControls draws: the volume and
 * the Sound are 🔊 among the menus (player-menus.tsx), not the bar's mute and slider.
 */
export function barControlsOf(shown: readonly Control[]): PlayerControl[] {
  const drawn: Partial<Record<Control, PlayerControl>> = {
    previous: "previous",
    seekBack: "steps",
    play: "play",
    next: "next",
    fullScreen: "fullScreen",
  };
  return [...new Set(shown.flatMap((control) => drawn[control] ?? []))];
}

/**
 * The overlay's own buttons on a device: its way up, 🔊's two parts, the menus and full screen, which
 * a device casting has not, being the remote (R55). 🔊 is drawn where either part has something in
 * it, and not where neither has (player-menus.tsx; D774 §12).
 */
function overlayExtras(device: OverlayDevice): Partial<Record<Control, boolean>> {
  return {
    up: !device.isReceiver,
    // 🔊's volume sliders, on a computer with no touch screen where the page sets the volume;
    // elsewhere only while a session's voices mix with the film (the owner, 2026-11-07, on D440 §2),
    // never for that on a cast's receiver, whose remote holds its sound (D440 §5).
    volume:
      (!device.isTelevision && !device.isTouch && device.isVolumeSettable) ||
      (device.hasVoicesToMix && !device.isReceiver),
    // 🔊's Sound rows, the boost, the range and an admin's file timing, on every device but a cast's
    // receiver, which has no menus (D774 §12, D407 §12).
    sound: !device.isReceiver,
    subtitles: !device.isReceiver,
    audio: !device.isReceiver,
    more: !device.isReceiver,
    fullScreen: !device.isCasting,
  };
}

/**
 * The order a surface draws its controls in. The pad reads as its grid (R43): previous and next,
 * the steps around pause, the volume; the bars show a part of it in the overlay's order (D407 §1).
 */
function orderOf(form: ControlForm): readonly Control[] {
  return form === "pad" ? padOrder : barOrder;
}

const padOrder: readonly Control[] = [
  "previous",
  "next",
  "seekBack",
  "play",
  "seekForward",
  "volume",
];

const barOrder: readonly Control[] = [
  "up",
  "previous",
  "seekBack",
  "play",
  "seekForward",
  "next",
  "volume",
  "sound",
  "subtitles",
  "audio",
  "more",
  "fullScreen",
];
