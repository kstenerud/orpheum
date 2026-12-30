// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of sound-delay.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { useState, useSyncExternalStore, type RefObject } from "react";
import {
  tabValue,
  type TabValue,
  useDeviceSoundOffsetMs,
  useDeviceSoundOffsetSet,
} from "./device-sound-offset-keeping.ts";
import { isEarlierRefusedFor, useSoundOffsetApplied } from "./sound-offset-applied.ts";
import { useSoundPart } from "./sound-panel.ts";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";

/** The file playing, and its sound offset as its playback started. */
export interface FileOffsetOf {
  readonly fileId: number;
  /** The file's offset as its playback started (D537 §4). */
  readonly initialMs: number;
}

/** A file's sound offset as it stands (D537): every person's, an admin's (D754 §3). */
export interface FileOffsetNow {
  readonly fileId: number;
  readonly ms: number;
}

/** The file's offset this tab last set, for the file it was set for; undefined until it sets one. */
export const fileInThisTab: TabValue<FileOffsetNow | undefined> = tabValue<
  FileOffsetNow | undefined
>(undefined);

/**
 * The file's sound offset as it stands now, as this tab last set it for the file or else as its
 * playback started; 0 for no file.
 */
export function useFileSoundOffset(file: FileOffsetOf | undefined): FileOffsetNow {
  const set = useSyncExternalStore(fileInThisTab.hear, fileInThisTab.get, fileInThisTab.get);
  if (file === undefined) {
    return { fileId: 0, ms: 0 };
  }
  return set?.fileId === file.fileId ? set : { fileId: file.fileId, ms: file.initialMs };
}

/** What a playback's start says of the sound's timing (D537 §4): the device's and the file's own. */
export interface PlaybackSoundOffsets {
  readonly soundOffsetMs: number;
  readonly fileSoundOffsetMs: number;
}

/**
 * This device's sound timing where no control of it is drawn but while one may be: a Watch Together
 * guest's, whose Sound menu (sound-menu.tsx) holds the control and comes and goes (the owner,
 * 2026-11-26: "put in their relative submenus"). It starts from the offset kept with the device this
 * tab is signed in on, and from in step for a tab on none, as the server gives a guest's playback
 * none (the owner, 2026-11-06: "Make it respect the sound offset. Put a control in watch together"),
 * and returns that start, for the menu's control. It plays the sound with the offset as the menu
 * leaves it, and has a cast's remote move it, a guest's part played on a receiver drawing no menu.
 */
export function useThisDeviceSoundTiming(videoRef: RefObject<HTMLVideoElement | null>): number {
  const initialMs = useThisDeviceSoundOffsetMs();
  const offsetMs = useDeviceSoundOffsetMs(initialMs);
  const { setTo } = useDeviceOffsetSet(videoRef, 0);
  useSoundOffsetApplied(videoRef, offsetMs);
  useMovedByTheRemote(offsetMs, setTo);
  return initialMs;
}

/**
 * The sound's timing of a film the page plays, held with its tracks (player-tracks.tsx), not by the
 * Sound menu's control, which is drawn only while its menu is open: the sound plays the device's
 * offset and the file's from the film's start, and a cast's remote moves the device's on a receiver
 * drawing no menu. Held by the menu's control alone, a film started in step with no offset and was
 * moved by the whole of it as its menu first opened (the owner, 2026-12-14, on the TCL TV: "as soon
 * as I bring up the audio menu, even without selecting anything inside, the sound is suddenly out
 * of sync").
 */
export function usePlayedSoundTiming(
  videoRef: RefObject<HTMLVideoElement | null>,
  played: { readonly fileId: number; readonly offsets: PlaybackSoundOffsets },
): void {
  const { fileId, offsets } = played;
  const offsetMs = useDeviceSoundOffsetMs(offsets.soundOffsetMs);
  const fileMs = useFileSoundOffset({ fileId, initialMs: offsets.fileSoundOffsetMs }).ms;
  const { setTo } = useDeviceOffsetSet(videoRef, fileMs);
  useSoundOffsetApplied(videoRef, offsetMs + fileMs);
  useMovedByTheRemote(offsetMs, setTo);
}

/**
 * Sets the device's offset this tab plays with, held to the longest, and keeps it with the device
 * as presses settle (useDeviceSoundOffsetSet); says whether it is wanted earlier, with the file's
 * fileMs, than this film can play it, and a write that failed.
 */
export function useDeviceOffsetSet(
  videoRef: RefObject<HTMLVideoElement | null>,
  fileMs: number,
): {
  readonly setTo: (wanted: number) => void;
  readonly isEarlierRefused: boolean;
  readonly failure: { readonly cause: unknown } | undefined;
} {
  const kept = useDeviceSoundOffsetSet();
  // Whether the sound is wanted earlier than this film can play it: it plays as its own file.
  const [isEarlierRefused, setIsEarlierRefused] = useState(false);
  const setTo = (wanted: number): void => {
    const next = kept.setTo(wanted);
    setIsEarlierRefused(isEarlierRefusedFor(videoRef, next + fileMs));
  };
  return { setTo, isEarlierRefused, failure: kept.failure };
}

/**
 * The sound offset kept with the device this tab is signed in on, as who is signed in says it (GET
 * /me's device, D480 §5), read for no list of devices; 0 for none, or until read.
 */
function useThisDeviceSoundOffsetMs(): number {
  const { session } = useServices();
  const { me } = useMe(session.deviceId() !== undefined);
  return me.state === "loaded" ? (me.value.device?.soundOffsetMs ?? 0) : 0;
}

/**
 * Has a cast's remote move the timing too, as the control's own press (sound-panel.ts): the control
 * under the video, or a guest's timing held for its menu (useThisDeviceSoundTiming), says how it
 * stands, ms, and the Sound menu's copy, which comes and goes, says nothing (undefined).
 */
export function useMovedByTheRemote(ms: number | undefined, setTo: (ms: number) => void): void {
  useSoundPart(ms === undefined ? undefined : { kind: "soundOffset", ms }, (choice) => {
    if (choice.kind === "soundOffset") {
      setTo(choice.ms);
    }
  });
}
