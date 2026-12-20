// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { useState, useSyncExternalStore, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  forgetDeviceSoundOffsetSetInThisTab,
  tabValue,
  useDeviceSoundOffsetMs,
  useDeviceSoundOffsetSet,
} from "./device-sound-offset-keeping.ts";
import { isEarlierRefusedFor, useSoundOffsetApplied } from "./sound-offset-applied.ts";
import {
  deviceTimingText,
  SoundOffsetInput,
  TimingNotes,
  TimingRow,
  timingText,
} from "./sound-offset-input.tsx";
import { useSoundPart } from "./sound-panel.ts";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";

/** Forgets the offsets this tab set, the device's and a file's, for a test. */
export function forgetSoundOffsetSetInThisTab(): void {
  forgetDeviceSoundOffsetSetInThisTab();
  forgetFileSoundOffsetSetInThisTab();
}

/** A file's sound offset as a playback's start says it (D537 §4). */
export type FileSoundOffset = components["schemas"]["FileSoundOffsetBody"];

/** The file playing, and its sound offset as its playback started. */
export interface FileOffsetOf {
  readonly fileId: number;
  readonly initial: FileSoundOffset;
}

/** A file's sound offset as it stands (D537): every person's, an admin's (D754 §3). */
interface FileOffsetNow {
  readonly fileId: number;
  readonly ms: number;
}

/** The file's offset this tab last set, for the file it was set for; undefined until it sets one. */
const fileInThisTab = tabValue<FileOffsetNow | undefined>(undefined);

/** Sets a file's offset as it now stands for the person, telling every control. */
export function setFileSoundOffsetInThisTab(now: FileOffsetNow): void {
  fileInThisTab.set(now);
}

/** Forgets the file's offset this tab set, for a test. */
function forgetFileSoundOffsetSetInThisTab(): void {
  fileInThisTab.set(undefined);
}

/**
 * The file's sound offset as it stands now, as this tab last set it for the file or else as its
 * playback started; 0 for no file.
 */
export function useFileSoundOffset(file: FileOffsetOf | undefined): FileOffsetNow {
  const set = useSyncExternalStore(fileInThisTab.hear, fileInThisTab.get, fileInThisTab.get);
  if (file === undefined) {
    return { fileId: 0, ms: 0 };
  }
  return set?.fileId === file.fileId
    ? set
    : { fileId: file.fileId, ms: file.initial.soundOffsetMs };
}

/**
 * The timing of this device's sound against its picture, under the video, which a person sets once
 * on a device that plays one of them late and the browser cannot tell: the owner's TCL TV, in TV
 * Bro, plays its sound half a second late (2026-10-24). Later holds the sound back; earlier moves a
 * streamed film's sound chunks forward, which a film playing its own file cannot, and says so. It is
 * the device's own, kept by the core with the device and given with each playback (initialMs), or
 * as this tab last set it, every control drawn showing the one value; it applies at once, and the
 * player counts Web Audio's own latency. A Watch Together viewer with no device of its own still
 * sets it, kept by the tab alone (the owner, 2026-11-06: "Put a control in watch together"). It is
 * typed, or stepped by − and +, in a stepper (SoundOffsetInput), its label "Sound on this device"
 * leading it. As an entry of ⁝'s list (isInAList, player-menus.tsx), it is a row of the list, not a
 * button that opens a pop-up (the owner, 2026-11-22).
 */
export function SoundOffsetControl(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly initialMs: number;
  /** The file playing and its offset as its playback started (D537), which plays with this. */
  readonly file?: FileOffsetOf | undefined;
  readonly isInAList?: boolean;
}): JSX.Element | null {
  const { t } = useTranslation();
  const offsetMs = useDeviceSoundOffsetMs(props.initialMs);
  const fileMs = useFileSoundOffset(props.file).ms;
  const { setTo, isEarlierRefused, failure } = useDeviceOffsetSet(props.videoRef, fileMs);
  useSoundOffsetApplied(props.videoRef, offsetMs + fileMs);
  const isInAList = props.isInAList === true;
  useMovedByTheRemote(isInAList ? undefined : offsetMs, setTo);
  return (
    <TimingRow
      isInAList={isInAList}
      notes={<TimingNotes isEarlierRefused={isEarlierRefused} failure={failure} />}
    >
      {isInAList ? (
        <SoundOffsetInput
          label={t("play.soundOffset.thisDevice")}
          fieldLabel={t("play.soundOffset.field")}
          valueText={deviceTimingText(t, offsetMs, "thisDevice")}
          ms={offsetMs}
          stepLabels={{
            earlier: t("play.soundOffset.thisDeviceEarlier"),
            later: t("play.soundOffset.thisDeviceLater"),
          }}
          onChange={setTo}
        />
      ) : (
        <SoundOffsetInput
          label={t("play.soundOffset.row")}
          fieldLabel={t("play.soundOffset.field")}
          valueText={timingText(t, offsetMs)}
          ms={offsetMs}
          onChange={setTo}
        />
      )}
    </TimingRow>
  );
}

/** What a playback's start says of the sound's timing (D537 §4): the device's and the file's own. */
export interface PlaybackSoundOffsets {
  readonly soundOffsetMs: number;
  readonly fileSoundOffset: FileSoundOffset;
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
  const fileMs = useFileSoundOffset({ fileId, initial: offsets.fileSoundOffset }).ms;
  const { setTo } = useDeviceOffsetSet(videoRef, fileMs);
  useSoundOffsetApplied(videoRef, offsetMs + fileMs);
  useMovedByTheRemote(offsetMs, setTo);
}

/**
 * Sets the device's offset this tab plays with, held to the longest, and keeps it with the device
 * as presses settle (useDeviceSoundOffsetSet); says whether it is wanted earlier, with the file's
 * fileMs, than this film can play it, and a write that failed.
 */
function useDeviceOffsetSet(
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
function useMovedByTheRemote(ms: number | undefined, setTo: (ms: number) => void): void {
  useSoundPart(ms === undefined ? undefined : { kind: "soundOffset", ms }, (choice) => {
    if (choice.kind === "soundOffset") {
      setTo(choice.ms);
    }
  });
}
