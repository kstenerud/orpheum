// SPDX-License-Identifier: MPL-2.0

/**
 * Local devices as the sheet draws them (session-sheet.tsx's PersonsSheet, without the sheet around
 * it), for the tests of casting from it; and the presses a cast to a device takes there: its row,
 * then Cast to in its details (plans/local-devices.md §1–§3).
 */

import type { JSX } from "react";

import type { CastFilm } from "./cast.ts";
import { LocalDeviceDetails } from "./local-device-details.tsx";
import { LocalDevicesList } from "./local-devices-list.tsx";
import { useLocalDevicesShown } from "./local-devices-sheet.ts";
import type { LocalDevice } from "./my-playing.ts";
import type { SignedInMe } from "./signed-in-me.ts";
import { click, settleUntil } from "./test-dom.tsx";

/** Local devices sending film's film, a device's details in the list's place once its row is pressed. */
export function LocalDevicesShown(props: {
  readonly film: () => CastFilm | undefined;
  readonly onAirPlayPressed?: () => void;
  readonly onChromecastPicked?: (() => void) | undefined;
  /** Told as details close the sheet, as a move or AirPlay controls do; then, back to the list. */
  readonly onClose?: () => void;
}): JSX.Element {
  const shown = useLocalDevicesShown(props.film, props.onChromecastPicked);
  const close = (): void => {
    props.onClose?.();
    shown.pick(undefined);
  };
  if (shown.picked !== undefined) {
    return <LocalDeviceDetails row={shown.picked} shown={shown} onClose={close} />;
  }
  return (
    <LocalDevicesList
      shown={shown}
      onAirPlayPressed={
        props.onAirPlayPressed ??
        (() => {
          // nothing to close
        })
      }
    />
  );
}

/** An idle device of the person's on this network, as GET /me/local-devices lists it. */
export function idleDevice(deviceId: number, name: string, canCastTo = true): LocalDevice {
  return {
    deviceId,
    name,
    kind: "orpheum",
    isThisDevice: false,
    lastSeenAtMs: 1_790_000_000_000,
    canCastTo,
  };
}

/** The Fire TV, device 2, playing file 4, "Film 4", of session sessionId. */
export function fireTvPlaying(sessionId: number): LocalDevice {
  return {
    ...idleDevice(2, "Fire TV", false),
    film: {
      sessionId,
      fileId: 4,
      itemId: 40,
      filmName: "Film 4",
      durationMs: 600_000,
      positionMs: 61_000,
      isPlaying: true,
      isSeat: false,
    },
  };
}

/** Signed in as a person, whose details are still being read: the sheet lists Local devices (D875). */
export const signedIn: SignedInMe = {
  me: { state: "loading" },
  readMeAgain: () => undefined,
  keepMe: () => undefined,
};

/** GET /me/local-devices answering devices, as a test's served answers name it. */
export function localDevicesAnswer(
  devices: readonly LocalDevice[],
): Record<"GET /me/local-devices", readonly [number, unknown]> {
  return { "GET /me/local-devices": [200, { devices }] };
}

/** The row of the device named name, a button where its details offer something. */
export function deviceRow(name: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>("button.local-devices__row")].find(
    (each) => each.querySelector(".local-devices__name")?.lastChild?.textContent === name,
  );
}

/** The names of the rows listed, this device's first. */
export function deviceRows(): (string | null | undefined)[] {
  return [...document.body.querySelectorAll(".local-devices__row")].map(
    (each) => each.querySelector(".local-devices__name")?.lastChild?.textContent,
  );
}

/** Presses the device named name's row, then Cast to in its details. */
export async function castToDevice(name: string): Promise<void> {
  await pressInDetails(name, `Cast to ${name}`);
}

/** Presses the device named name's row once listed, opening its details. */
export async function openDetails(name: string): Promise<void> {
  await settleUntil(() => deviceRow(name) !== undefined);
  await click(deviceRow(name));
}

/** Presses the device named name's row, then the button of its details named label. */
export async function pressInDetails(name: string, label: string): Promise<void> {
  await openDetails(name);
  await settleUntil(() => detailsButton(label) !== undefined);
  await click(detailsButton(label));
}

/** The button of a device's details named label, its lines under it. */
export function detailsButton(label: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>(".local-details__button")].find(
    (each) => each.querySelector(".local-details__label")?.textContent === label,
  );
}

/** The names of a device's details' buttons, in their order. */
export function detailsButtons(): (string | null | undefined)[] {
  return [...document.body.querySelectorAll(".local-details__button")].map(
    (each) => each.querySelector(".local-details__label")?.textContent,
  );
}
