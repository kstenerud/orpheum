// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { TFunction } from "i18next";
import { reportFailure } from "@orpheum/sdk/problem";
import { use, useState, useSyncExternalStore, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useFilePreferenceWrites, type FilePreferenceWrites } from "./file-preferences.ts";
import { latestWrite, useSendsWhatWaitsAsItCloses } from "./latest-write.ts";
import { KeptOpen } from "./over-video-menu.tsx";
import {
  heldToLongest,
  soundOffsetKeptAfterMs,
  tabValue,
  useDeviceSoundOffsetMs,
} from "./device-sound-offset-keeping.ts";
import {
  setFileSoundOffsetInThisTab,
  useFileSoundOffset,
  type PlaybackSoundOffsets,
  type FileOffsetOf,
} from "./sound-delay.tsx";
import { SoundOffsetInput, TimingNotes } from "./sound-offset-input.tsx";
import { isEarlierRefusedFor } from "./sound-offset-applied.ts";
import { IsAdminContext } from "./is-admin.ts";

/** What failed last in keeping a file's timing for everyone. */
interface FileOffsetFailure {
  readonly fileId: number;
  readonly cause: unknown;
}

/** The failure this tab last met in keeping a file's timing, held past the menu's closing. */
const failureInThisTab = tabValue<FileOffsetFailure | undefined>(undefined);

/** Forgets the failure this tab met for a file's timing, for a test. */
export function forgetFileSoundOffsetFailure(): void {
  failureInThisTab.set(undefined);
}

/**
 * The file's timing (D537, D754 §3): an admin's alone, and every person's. A stepper as the
 * device's is, starting at the file's offset; a step keeps it for everyone (PUT
 * /files/{id}/sound-offset), the last of a run as presses settle. The sound plays with the file's and
 * the device's added. Its notes say what failed and that the film cannot play its sound earlier.
 * Anyone else sees nothing: a viewer asks an admin through a problem report (D537 §5).
 */
export function FileSoundOffsetEntries(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly file: FileOffsetOf;
  /** The device's offset the playback started with, which plays with this one. */
  readonly deviceInitialMs: number;
}): JSX.Element | null {
  const isAdmin = use(IsAdminContext);
  return isAdmin ? <FileTiming {...props} /> : null;
}

/** This tab's last failure to keep a file's offset, where it is this file's. */
function useFailureOf(fileId: number): ReturnType<typeof failureInThisTab.get> | undefined {
  const failure = useSyncExternalStore(
    failureInThisTab.hear,
    failureInThisTab.get,
    failureInThisTab.get,
  );
  return failure?.fileId === fileId ? failure : undefined;
}

function FileTiming(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly file: FileOffsetOf;
  readonly deviceInitialMs: number;
}): JSX.Element {
  const { t } = useTranslation();
  const preferences = useFilePreferenceWrites();
  const now = useFileSoundOffset(props.file);
  const deviceMs = useDeviceSoundOffsetMs(props.deviceInitialMs);
  const shownFailure = useFailureOf(props.file.fileId);
  const [isEarlierRefused, setIsEarlierRefused] = useState(false);
  const writes = useEveryonesKept(preferences);
  const { fileId } = props.file;
  const setTo = (wanted: number): void => {
    const next = heldToLongest(wanted);
    setFileSoundOffsetInThisTab({ fileId, ms: next });
    setIsEarlierRefused(isEarlierRefusedFor(props.videoRef, deviceMs + next));
    writes.write({ fileId, ms: next });
  };
  return (
    <KeptOpen>
      <SoundOffsetInput
        label={t("play.soundOffset.thisFile")}
        fieldLabel={t("play.soundOffset.thisFileField")}
        valueText={fileTimingText(t, now.ms)}
        ms={now.ms}
        stepLabels={{
          earlier: t("play.soundOffset.thisFileEarlier"),
          later: t("play.soundOffset.thisFileLater"),
        }}
        onChange={setTo}
      />
      <TimingNotes
        isEarlierRefused={isEarlierRefused}
        failure={shownFailure}
        notKeptKey="play.soundOffset.fileNotKept"
      />
    </KeptOpen>
  );
}

/** The sound's timings a playback started with, as the overlay's menus are given them. */
export function soundOffsetsOf(decision: PlaybackSoundOffsets): PlaybackSoundOffsets {
  return { soundOffsetMs: decision.soundOffsetMs, fileSoundOffsetMs: decision.fileSoundOffsetMs };
}

/**
 * Keeps a file's offset for everyone as presses settle, one write at a time, as the device's is
 * (device-sound-offset-keeping.ts's useKeptOnDevice); a press still waiting is kept as the menu closes.
 */
function useEveryonesKept(preferences: FilePreferenceWrites): {
  readonly write: (offset: { readonly fileId: number; readonly ms: number }) => void;
} {
  const [writes] = useState(() =>
    latestWrite<{ readonly fileId: number; readonly ms: number }>(
      async ({ fileId, ms }) => {
        try {
          await preferences.keepEveryonesSoundOffset(fileId, ms);
        } catch (cause: unknown) {
          failureInThisTab.set({ fileId, cause });
          throw cause;
        }
      },
      soundOffsetKeptAfterMs,
      {
        kept: () => {
          failureInThisTab.set(undefined);
        },
        failed: reportFailure,
      },
    ),
  );
  useSendsWhatWaitsAsItCloses(writes);
  return writes;
}

/** What the file's timing says while not 0: how much later or earlier the file's sound plays. */
function fileTimingText(t: TFunction, ms: number): string {
  return ms > 0
    ? t("play.soundOffset.fileLater", { ms })
    : t("play.soundOffset.fileEarlier", { ms: -ms });
}
