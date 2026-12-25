// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getMyDeviceDataSaver, setMyDeviceDataSaver, type DeviceDataSaver } from "./accounts.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";

/** What the remote may change of the receiver's data saver (setMyDeviceDataSaver's request). */
export type DataSaverChange = Parameters<typeof setMyDeviceDataSaver>[2];

/** The receiver's data saver as the core has it, read as it is drawn, and a way to read it again. */
export function useDeviceDataSaver(deviceId: number): [DeviceDataSaver | undefined, () => void] {
  const { api } = useServices();
  const [resource, reload] = useResource(
    `device-data-saver:${String(deviceId)}`,
    () => getMyDeviceDataSaver(api, deviceId),
    { isKeptOnReload: true },
  );
  return [resource.state === "loaded" ? resource.value : undefined, reload];
}

/**
 * The receiver's data saver for its pop-up (D850 §3): as the core has it, a change PUT on the
 * receiver's device and read again after, and why the last change was not kept, a network the core
 * has not seen the receiver at since it started in words of its own.
 */
export function useChangingDeviceDataSaver(deviceId: number): {
  readonly dataSaver: DeviceDataSaver | undefined;
  readonly change: (asked: DataSaverChange) => void;
  readonly problem: string | undefined;
} {
  const { t } = useTranslation();
  const { api } = useServices();
  const [dataSaver, reload] = useDeviceDataSaver(deviceId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const change = (asked: DataSaverChange): void => {
    setMyDeviceDataSaver(api, deviceId, asked).then(
      () => {
        setProblem(undefined);
        reload();
      },
      (cause: unknown) => {
        setProblem(
          isRefusedAt(cause, "body.isNetworkLimited")
            ? t("cast.dataSaver.notSeen")
            : problemText(t, cause),
        );
        reload();
      },
    );
  };
  return { dataSaver, change, problem };
}
