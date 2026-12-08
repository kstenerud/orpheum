// SPDX-License-Identifier: MPL-2.0

/**
 * Keeping how far one of the person's devices moves its sound from its picture, on the server
 * (PUT /me/devices/{id}, setMyDeviceSoundOffset): the write the sound-timing control makes as its
 * presses settle (sound-delay.tsx).
 */

import { setMyDeviceSoundOffset } from "./accounts.ts";
import { useServices } from "./services.tsx";

/** A device's sound timing to keep: + later, in ms. */
export interface DeviceSoundOffset {
  readonly deviceId: number;
  readonly ms: number;
}

/** Keeps a device's sound timing through this page's API (setMyDeviceSoundOffset). */
export function useDeviceSoundOffsetKeeping(): (offset: DeviceSoundOffset) => Promise<void> {
  const { api } = useServices();
  return async ({ deviceId, ms }) => {
    await setMyDeviceSoundOffset(api, deviceId, ms);
  };
}
