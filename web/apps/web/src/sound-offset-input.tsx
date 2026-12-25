// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";
import "./play-words.ts";
import "./sound-offset-input.css";

import type { TFunction } from "i18next";
import { longestSoundOffsetMs } from "@orpheum/player/without-hls";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useDeviceSoundOffsetMs, useDeviceSoundOffsetSet } from "./device-sound-offset-keeping.ts";
import { Stack } from "./layout.tsx";
import { SettingLine } from "./setting-line.tsx";
import { problemText } from "./problem.ts";
import { Stepper } from "./stepper.tsx";

/** How much each press moves the sound, in milliseconds. */
const soundOffsetStepMs = 50;

/**
 * This device's Audio delay on its settings page (R62): the offset kept with the device this tab is
 * signed in on, keptMs as its list gives it, which every film it plays then plays with, stepped or
 * typed as a sound timing is, and kept as presses settle. No film plays here, so none refuses an
 * earlier sound, and the page loads no player.
 */
export function DeviceAudioDelay(props: { readonly keptMs: number }): JSX.Element {
  const { t } = useTranslation();
  const offsetMs = useDeviceSoundOffsetMs(props.keptMs);
  const { setTo, failure } = useDeviceSoundOffsetSet();
  return (
    <TimingRow isInAList={false} notes={<TimingNotes isEarlierRefused={false} failure={failure} />}>
      <SoundOffsetInput
        label={t("play.soundOffset.audioDelay")}
        fieldLabel={t("play.soundOffset.field")}
        valueText={timingText(t, offsetMs)}
        ms={offsetMs}
        onChange={(ms) => {
          setTo(ms);
        }}
      />
    </TimingRow>
  );
}

/**
 * A sound timing's stepper (stepper.tsx), the player's and a cast's remote's alike: the milliseconds
 * later the sound plays, below zero earlier, typed or stepped by soundOffsetStepMs, from the longest
 * earlier to the longest later the player plays; − earlier, + later. Its label leads its row, which
 * a second timing's row, a file's own, takes as this device's does.
 */
export function SoundOffsetInput(props: {
  readonly label: string;
  readonly fieldLabel: string;
  readonly valueText: string;
  readonly ms: number;
  /** What − and + are named where its row names them: the Sound menu's "This file earlier". */
  readonly stepLabels?: { readonly earlier: string; readonly later: string } | undefined;
  readonly onChange: (ms: number) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { stepLabels } = props;
  return (
    <Stepper
      label={props.label}
      fieldLabel={props.fieldLabel}
      valueText={props.valueText}
      value={props.ms}
      min={-longestSoundOffsetMs}
      max={longestSoundOffsetMs}
      step={soundOffsetStepMs}
      unit={t("play.soundOffset.unit")}
      stepDownLabel={
        stepLabels?.earlier ?? t("play.soundOffset.earlier", { ms: soundOffsetStepMs })
      }
      stepUpLabel={stepLabels?.later ?? t("play.soundOffset.later", { ms: soundOffsetStepMs })}
      onChange={props.onChange}
    />
  );
}

/**
 * The timing's parts under the video or on This device, or as an entry of a menu's list, its notes
 * below its row: there its label never changes, so its field and arrows stay where they are with
 * each press, where words that changed in one row with them moved the buttons between the row and
 * the next on the owner's TCL TV (2026-11-06).
 */
export function TimingRow(props: {
  readonly isInAList: boolean;
  readonly notes: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  return props.isInAList ? (
    <Stack space="1">
      {props.children}
      {props.notes}
    </Stack>
  ) : (
    <SettingLine control={props.children} notes={props.notes} />
  );
}

/**
 * What a timing says beneath it: that the film cannot play its sound earlier, or a timing not kept,
 * the device's, or a file's (notKeptKey). A timing not kept wraps to the width the rest sets, never
 * widening a menu it shows in, which would move the stepper above it (D538 §9).
 */
export function TimingNotes(props: {
  readonly isEarlierRefused: boolean;
  readonly failure: { readonly cause: unknown } | undefined;
  readonly notKeptKey?: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { isEarlierRefused, failure } = props;
  return (
    <>
      {isEarlierRefused ? (
        <p className="play__reason">{t("play.soundOffset.cannotEarlier")}</p>
      ) : null}
      {failure === undefined ? null : (
        <p className="play__reason sound-offset__not-kept">
          {t(props.notKeptKey ?? "thisDevice.soundOffsetNotKept", {
            problem: problemText(t, failure.cause),
          })}
        </p>
      )}
    </>
  );
}

/** The words a device's timing is said in: this device's, the player's own, or that device's, a cast's. */
const deviceTimingWords = {
  thisDevice: {
    inStep: "play.soundOffset.deviceInStep",
    later: "play.soundOffset.deviceLater",
    earlier: "play.soundOffset.deviceEarlier",
  },
  thatDevice: {
    inStep: "play.soundOffset.thatDeviceInStep",
    later: "play.soundOffset.thatDeviceLaterBy",
    earlier: "play.soundOffset.thatDeviceEarlierBy",
  },
} as const;

/**
 * What a device's timing says under its entry in the Sound menu's list: in step, or how much later or
 * earlier the sound plays on it; on this device, the player's, or on that device, a cast's remote's.
 */
export function deviceTimingText(
  t: TFunction,
  offsetMs: number,
  device: keyof typeof deviceTimingWords,
): string {
  const words = deviceTimingWords[device];
  if (offsetMs === 0) {
    return t(words.inStep);
  }
  return offsetMs > 0 ? t(words.later, { ms: offsetMs }) : t(words.earlier, { ms: -offsetMs });
}

/** What the timing says: in step, or how much later or earlier the sound plays. */
export function timingText(t: TFunction, offsetMs: number): string {
  if (offsetMs === 0) {
    return t("play.soundOffset.inStep");
  }
  return offsetMs > 0
    ? t("play.soundOffset.laterBy", { ms: offsetMs })
    : t("play.soundOffset.earlierBy", { ms: -offsetMs });
}
