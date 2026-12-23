// SPDX-License-Identifier: MPL-2.0

/**
 * Name this screen (D773 §4, R22): the sender asks once, as a cast is taken, for a name for the
 * screen taking it, where the screen is one of the person's own whose name its browser gave itself
 * at sign-in ("Chrome on Android") and its person never chose one (Device.isNameChosen). The name is
 * the device's, the one Your devices renames, so a rename reaches every open list at once (D752 §6).
 * A Chromecast's or AirPlay's screen names itself and is never asked (R22), nor is a television, with
 * no keyboard to type on (R22): name-this-screen-code.tsx's useScreenTakingTheCast. Loaded with the
 * dialog, in its chunk, not with the first page.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import { useMyDeviceChanges, useMyDevices } from "./my-devices.ts";
import { problemText } from "./problem.ts";
import { useRequest } from "./use-request.ts";

/** Name this screen, asked of one screen. */
export interface ScreenNaming {
  /** The screen asked of; its name now is the suggestion. */
  readonly device: Device;
  readonly isBusy: boolean;
  /** Why the name last saved was refused, where it was. */
  readonly problem: string | undefined;
  /** Keeps name as the screen's, its person's choice from then: not asked again. */
  readonly save: (name: string) => void;
  /**
   * Keeps the screen's name as it is, as its person's choice: not asked again, here at once, and
   * anywhere else once the server has it.
   */
  readonly skip: () => void;
}

/**
 * Name this screen for the device deviceId, while it is to be asked: listed among the person's
 * devices, its name never chosen, and not answered here yet; undefined otherwise.
 */
export function useScreenNaming(deviceId: number): ScreenNaming | undefined {
  const { t } = useTranslation();
  const [devices] = useMyDevices();
  const changes = useMyDeviceChanges();
  // Answered here, asked no more though the devices read before the answer say otherwise.
  const [answeredIds, setAnsweredIds] = useState<readonly number[]>([]);
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  if (devices.state !== "loaded" || answeredIds.includes(deviceId)) {
    return undefined;
  }
  const device = devices.value.find((each) => each.id === deviceId);
  if (device === undefined || device.isNameChosen) {
    return undefined;
  }
  const answered = (): void => {
    setAnsweredIds((ids) => [...ids, device.id]);
  };
  return {
    device,
    isBusy,
    problem,
    save: (name) => {
      const kept = name.trim();
      runRequest(async () => {
        await changes.rename(device.id, kept === "" ? device.name : kept);
        answered();
      });
    },
    skip: () => {
      answered();
      runRequest(async () => {
        await changes.rename(device.id, device.name);
      });
    },
  };
}
