// SPDX-License-Identifier: MPL-2.0

/**
 * How far this device moves its sound from its picture, without the player: the offset this tab last
 * set, which every control drawn hears, and its keeping on the server (PUT /me/devices/{id},
 * setMyDeviceSoundOffset) as presses settle. The player's controls (sound-delay.tsx) and This
 * device's Audio delay (sound-offset-input.tsx, R62) set it alike; only the player's play it, so this
 * loads no hls.js for a page that plays nothing.
 */

import { longestSoundOffsetMs } from "@orpheum/player/without-hls";
import { reportFailure } from "@orpheum/sdk/problem";
import { useState, useSyncExternalStore } from "react";

import { setMyDeviceSoundOffset } from "./accounts.ts";
import { latestWrite, useSendsWhatWaitsAsItCloses } from "./latest-write.ts";
import { useServices } from "./services.ts";

/** A device's sound timing to keep: + later, in ms. */
interface DeviceSoundOffset {
  readonly deviceId: number;
  readonly ms: number;
}

/**
 * How long after the last press the device keeps the timing: a run of presses is one write, of
 * where it ended. A justified constant: past a quick run of presses, short beside a person's wait
 * to hear the change.
 */
export const soundOffsetKeptAfterMs = 500;

/**
 * A value this tab last set, which every control drawn hears (useSyncExternalStore): the hidden one
 * under the film and the player's menu alike (D407 §8), so neither moves from a stale one, and a
 * playback asked for before it was set, as a film page's warm-up is, takes it: the owner set 0
 * during one film and the next started at the 50 before it (2026-10-24).
 */
export interface TabValue<T> {
  readonly get: () => T;
  readonly set: (value: T) => void;
  readonly hear: (listener: () => void) => () => void;
}

/** A value this tab sets, starting at initial (TabValue). */
export function tabValue<T>(initial: T): TabValue<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      for (const listener of listeners) {
        listener();
      }
    },
    hear: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The device's offset this tab last set; undefined until it sets one. */
const deviceInThisTab = tabValue<number | undefined>(undefined);

/** The device's offset as this tab last set it, else as the playback started (initialMs). */
export function useDeviceSoundOffsetMs(initialMs: number): number {
  return (
    useSyncExternalStore(deviceInThisTab.hear, deviceInThisTab.get, deviceInThisTab.get) ??
    initialMs
  );
}

/** Forgets the device's offset this tab set, for a test. */
export function forgetDeviceSoundOffsetSetInThisTab(): void {
  deviceInThisTab.set(undefined);
}

/** A sound offset held to the longest the player plays, earlier or later. */
export function heldToLongest(ms: number): number {
  return Math.min(Math.max(ms, -longestSoundOffsetMs), longestSoundOffsetMs);
}

/**
 * Sets the device's offset this tab plays with, held to the longest, and keeps it with the device
 * this tab is signed in on as presses settle (useKeptOnDevice); setTo returns the offset set, and
 * failure is a write that failed.
 */
export function useDeviceSoundOffsetSet(): {
  readonly setTo: (wanted: number) => number;
  readonly failure: { readonly cause: unknown } | undefined;
} {
  const { session } = useServices();
  const { keep, failure } = useKeptOnDevice();
  const deviceId = session.deviceId();
  const setTo = (wanted: number): number => {
    const next = heldToLongest(wanted);
    deviceInThisTab.set(next);
    if (deviceId !== undefined) {
      keep({ deviceId, ms: next });
    }
    return next;
  };
  return { setTo, failure };
}

/**
 * Keeps the timing with the device as presses settle (the audit of 2026-10-25, W9): the last of a
 * run, soundOffsetKeptAfterMs after it, one write at a time, so a slower earlier write over the
 * relay cannot land after a later one and leave the core an older value than the page shows. A
 * press still waiting is kept as the control goes. A write that failed is reported, and its cause
 * held until one is kept, for the control to say so.
 */
function useKeptOnDevice(): {
  readonly keep: (offset: DeviceSoundOffset) => void;
  readonly failure: { readonly cause: unknown } | undefined;
} {
  const { api } = useServices();
  const [failure, setFailure] = useState<{ readonly cause: unknown } | undefined>(undefined);
  const [writes] = useState(() =>
    latestWrite<DeviceSoundOffset>(
      async ({ deviceId, ms }) => {
        await setMyDeviceSoundOffset(api, deviceId, ms);
      },
      soundOffsetKeptAfterMs,
      {
        kept: () => {
          setFailure(undefined);
        },
        failed: (cause) => {
          reportFailure(cause);
          setFailure({ cause });
        },
      },
    ),
  );
  useSendsWhatWaitsAsItCloses(writes);
  return { keep: writes.write, failure };
}
