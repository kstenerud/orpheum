// SPDX-License-Identifier: MPL-2.0

/**
 * One's own devices, as one's account and This device show them (GET /me/devices, under the tab's
 * one key for them, D480 §3), and the changes one makes to them: renaming one, removing one and
 * signing every other out.
 */

import { useCallback, useEffect, useMemo } from "react";

import {
  listMyDevices,
  myDevicesKey,
  removeMyDevice,
  renameMyDevice,
  signOutElsewhere,
  type Device,
} from "./accounts.ts";
import { useServices } from "./services.ts";
import { readAgain, useResource, type Resource, type ResourceOptions } from "./use-resource.ts";

/**
 * One's own devices, most recently used first, and how to read them again; given, where a value the
 * tab holds stands for the read (Cast's menu, cast-devices-open.ts), it asks nothing. Every reader
 * shows the list the tab last read, which a change the server tells reads again
 * (useReadsMyDevicesAgainAsTheyChange).
 */
export function useMyDevices(
  options: Pick<ResourceOptions<Device[]>, "given" | "isKeptThroughFailure"> = {},
): [Resource<Device[]>, () => void] {
  const { api } = useServices();
  return useResource(myDevicesKey, () => listMyDevices(api), options);
}

/**
 * Reads the person's devices again each time the server says they changed (changes,
 * LiveSnapshot.devicesChanges), for every list of them open: a device renamed on one page shows its
 * new name on every other, Cast's menu too, with no reload (D752 §6).
 */
export function useReadsMyDevicesAgainAsTheyChange(changes: number): void {
  const readMyDevicesAgain = useReadMyDevicesAgain();
  useEffect(() => {
    if (changes > 0) {
      readMyDevicesAgain();
    }
  }, [changes, readMyDevicesAgain]);
}

/**
 * How to read the person's devices again for every list of them open, each keeping what it shows
 * until the answer, and through a failure (use-resource.ts's readAgain).
 */
export function useReadMyDevicesAgain(): () => void {
  const { api } = useServices();
  return useCallback(() => {
    readAgain(myDevicesKey, () => listMyDevices(api));
  }, [api]);
}

/** The changes one makes to one's own devices; each fails with why the server refused it. */
export interface MyDeviceChanges {
  readonly rename: (deviceId: number, name: string) => Promise<void>;
  /** Removes the device: it is signed out at its next request (D218 §4). */
  readonly remove: (deviceId: number) => Promise<void>;
  /** Signs every other device out, under the click's key; they stay listed. */
  readonly signOutElsewhere: (idempotencyKey: string) => Promise<void>;
}

/** The changes one makes to one's own devices, on the app's server. */
export function useMyDeviceChanges(): MyDeviceChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      rename: (deviceId, name) => renameMyDevice(api, deviceId, name),
      remove: (deviceId) => removeMyDevice(api, deviceId),
      signOutElsewhere: (idempotencyKey) => signOutElsewhere(api, idempotencyKey),
    }),
    [api],
  );
}
