// SPDX-License-Identifier: MPL-2.0

/** The person's other devices Cast's menu lists (cast-to.tsx's CastTargets). */

import { useEffect, useMemo, useRef, useState } from "react";

import { myDevicesKey, type Device } from "./accounts.ts";
import { useMyDevices, useReadMyDevicesAgain } from "./my-devices.ts";
import { heldAnswer, type Resource } from "./use-resource.ts";

/**
 * The person's other devices open now, from the tab's one list of their devices (useMyDevices),
 * which the live connection's ids pick from: opening the menu asks nothing while the list the tab
 * held as the menu opened names every device connected (D480 §3); no list held reads it, and a
 * device connected that the list shown does not name reads it again, once for each such set. The list shown is the tab's, which every read of it,
 * and every change the server tells (D752 §6), reaches; while isReconnecting, a read that fails
 * keeps it (D564 §4). What the tab held at the opening is state, since a drawing must not read the
 * tab's answers (D650 §3), and decides the asking alone, never what shows.
 */
export function useDevicesOpen(
  connectedDeviceIds: readonly number[],
  isReconnecting: boolean,
): Resource<Device[]> {
  const [heldAtOpening] = useState(() => heldAnswer<Device[]>(myDevicesKey));
  const isEveryOneNamed =
    heldAtOpening !== undefined &&
    connectedDeviceIds.every((id) => heldAtOpening.some((each) => each.id === id));
  const [listed] = useMyDevices({
    given: isEveryOneNamed ? { value: heldAtOpening } : undefined,
    isKeptThroughFailure: isReconnecting,
  });
  useReadsAgainForUnnamed(listed, connectedDeviceIds, isReconnecting);
  return useMemo(
    () =>
      listed.state === "loaded"
        ? { state: "loaded", value: otherDevicesOpen(listed.value, connectedDeviceIds) }
        : listed,
    [listed, connectedDeviceIds],
  );
}

/**
 * The person's devices open now but this one, as their list orders them, most recently used first,
 * and none in the Watch Together session they are in, whose cast would take it from the session (D384
 * §3: the owner's S23, casting to the Mac that hosted the session, ended it, 2026-10-30).
 */
function otherDevicesOpen(
  devices: readonly Device[],
  connectedDeviceIds: readonly number[],
): Device[] {
  return devices.filter(
    (device) =>
      !device.isThisDevice &&
      device.isSignedIn &&
      device.isInYourWatchTogether !== true &&
      connectedDeviceIds.includes(device.id),
  );
}

/**
 * Reads the person's devices again as the live connection names a device connected that
 * listed does not, once for each set of such devices: one signed in while the menu is open (the
 * owner, staging, 2026-11-07), and a list kept through a reconnection that the connection, back,
 * outgrows. A list still without it, read again, is not read once more until the connection is
 * back: a read while reconnecting may fail, the list kept.
 */
function useReadsAgainForUnnamed(
  listed: Resource<Device[]>,
  connectedDeviceIds: readonly number[],
  isReconnecting: boolean,
): void {
  const readAgain = useReadMyDevicesAgain();
  const unnamed =
    listed.state === "loaded"
      ? connectedDeviceIds.filter((id) => !listed.value.some((each) => each.id === id)).join(",")
      : "";
  const askedFor = useRef("");
  useEffect(() => {
    const asking = `${unnamed}${isReconnecting ? " reconnecting" : ""}`;
    if (unnamed !== "" && asking !== askedFor.current) {
      askedFor.current = asking;
      readAgain();
    }
  }, [unnamed, isReconnecting, readAgain]);
}
