// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  forgetDeviceSoundOffsetSetInThisTab,
  useDeviceSoundOffsetMs,
} from "./device-sound-offset-keeping.ts";
import { useSoundOffsetApplied } from "./sound-offset-applied.ts";
import {
  deviceTimingText,
  SoundOffsetInput,
  TimingNotes,
  TimingRow,
  timingText,
} from "./sound-offset-input.tsx";

import {
  type FileOffsetOf,
  useFileSoundOffset,
  fileInThisTab,
  type FileOffsetNow,
  useMovedByTheRemote,
  useDeviceOffsetSet,
} from "./sound-delay-hooks.ts";

/** Forgets the offsets this tab set, the device's and a file's, for a test. */
export function forgetSoundOffsetSetInThisTab(): void {
  forgetDeviceSoundOffsetSetInThisTab();
  forgetFileSoundOffsetSetInThisTab();
}

/** Sets a file's offset as it now stands for the person, telling every control. */
export function setFileSoundOffsetInThisTab(now: FileOffsetNow): void {
  fileInThisTab.set(now);
}

/** Forgets the file's offset this tab set, for a test. */
function forgetFileSoundOffsetSetInThisTab(): void {
  fileInThisTab.set(undefined);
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
 * leading it. As an entry of a menu's list (isInAList), it is a row of the list, not a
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
