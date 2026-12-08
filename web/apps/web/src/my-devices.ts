// SPDX-License-Identifier: MPL-2.0

/**
 * One's own devices, as one's account and This device show them (GET /me/devices, under the tab's
 * one key for them, D480 §3), and the changes one makes to them: renaming one, removing one and
 * signing every other out.
 */

import { useMemo } from "react";

import {
  listMyDevices,
  myDevicesKey,
  removeMyDevice,
  renameMyDevice,
  signOutElsewhere,
  type Device,
} from "./accounts.ts";
import { useServices } from "./services.tsx";
import { useResource, type Given, type Resource } from "./use-resource.ts";

/**
 * One's own devices, most recently used first, and how to read them again; given, where a value the
 * tab holds stands for the read (Cast's menu, cast-devices-open.ts), it asks nothing.
 */
export function useMyDevices(given?: Given<Device[]>): [Resource<Device[]>, () => void] {
  const { api } = useServices();
  return useResource(myDevicesKey, () => listMyDevices(api), { given });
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
