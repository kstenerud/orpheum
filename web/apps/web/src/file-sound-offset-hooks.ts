// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of file-sound-offset.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { reportFailure } from "@orpheum/sdk/problem";
import { useState, useSyncExternalStore } from "react";
import type { FilePreferenceWrites } from "./file-preferences.ts";
import { latestWrite, useSendsWhatWaitsAsItCloses } from "./latest-write.ts";
import { soundOffsetKeptAfterMs, tabValue, type TabValue } from "./device-sound-offset-keeping.ts";

/** What failed last in keeping a file's timing for everyone. */
interface FileOffsetFailure {
  readonly fileId: number;
  readonly cause: unknown;
}

/** The failure this tab last met in keeping a file's timing, held past the menu's closing. */
export const failureInThisTab: TabValue<FileOffsetFailure | undefined> = tabValue<
  FileOffsetFailure | undefined
>(undefined);

/** This tab's last failure to keep a file's offset, where it is this file's. */
export function useFailureOf(fileId: number): ReturnType<typeof failureInThisTab.get> | undefined {
  const failure = useSyncExternalStore(
    failureInThisTab.hear,
    failureInThisTab.get,
    failureInThisTab.get,
  );
  return failure?.fileId === fileId ? failure : undefined;
}

/**
 * Keeps a file's offset for everyone as presses settle, one write at a time, as the device's is
 * (device-sound-offset-keeping.ts's useKeptOnDevice); a press still waiting is kept as the menu closes.
 */
export function useEveryonesKept(preferences: FilePreferenceWrites): {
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
