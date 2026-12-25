// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import "./cast-words.ts";

import type { OfferedRung } from "@orpheum/player";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { getMyDeviceDataSaver, setMyDeviceDataSaver, type DeviceDataSaver } from "./accounts.ts";
import { DataSaverChoices, DataSaverEntry } from "./data-cap-choices.tsx";
import { useLive } from "./page-live.ts";
import { useIsGuest } from "./play-guest.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";

/**
 * ⚙'s Data saver on the cast's remote, the player's (data-cap-choices.tsx) over the device cast to
 * (D850 §3): its entry for the menu, first in it, and its pop-up, drawn outside the menu. A receiver
 * shows no ⚙ of its own, so its quality for limited networks and whether its network is limited are
 * set here, kept by the core for the receiver as its own (D850 §1), which plays its next chunks under
 * them (D850 §4). Both read the receiver's data saver from the core as they are drawn, the entry each
 * time ⚙ opens, and again after each change. No entry where the receiver's playback is offered no
 * rungs (it plays its own file, or nothing yet), for a guest's remote, refused the person's routes
 * (D469 §4), or before the remote knows the receiver.
 */
export function useDataSaverFromTheRemote(): {
  readonly entry: JSX.Element | null;
  readonly dialog: JSX.Element | null;
} {
  const [isOpen, setIsOpen] = useState(false);
  const isGuest = useIsGuest();
  const receiverDeviceId = useLive().sending?.receiverDeviceId ?? 0;
  if (isGuest || receiverDeviceId === 0) {
    return { entry: null, dialog: null };
  }
  return {
    entry: (
      <RemoteDataSaverEntry
        deviceId={receiverDeviceId}
        onOpen={() => {
          setIsOpen(true);
        }}
      />
    ),
    dialog: isOpen ? (
      <RemoteDataSaverDialog
        deviceId={receiverDeviceId}
        onClose={() => {
          setIsOpen(false);
        }}
      />
    ) : null,
  };
}

/** The receiver's data saver as the core has it, read as it is drawn, and a way to read it again. */
function useDeviceDataSaver(deviceId: number): [DeviceDataSaver | undefined, () => void] {
  const { api } = useServices();
  const [resource, reload] = useResource(
    `device-data-saver:${String(deviceId)}`,
    () => getMyDeviceDataSaver(api, deviceId),
    { isKeptOnReload: true },
  );
  return [resource.state === "loaded" ? resource.value : undefined, reload];
}

/** The rungs the receiver's playback is offered, as the player lists its own. */
function rungsOf(dataSaver: DeviceDataSaver | undefined): readonly OfferedRung[] {
  return (dataSaver?.rungs ?? []).map((rung) => ({ kbps: rung.kbps, height: rung.height }));
}

/** The core's quality for limited networks, 0 for none, as Data saver's choices say it. */
function capOf(dataSaver: DeviceDataSaver | undefined): number | undefined {
  const kbps = dataSaver?.limitedNetworkCapKbps ?? 0;
  return kbps === 0 ? undefined : kbps;
}

/** ⚙'s row over the receiver: "Data saver: Off", or "On · 480p"; nothing until it is read with rungs. */
function RemoteDataSaverEntry(props: {
  readonly deviceId: number;
  readonly onOpen: () => void;
}): JSX.Element | null {
  const [dataSaver] = useDeviceDataSaver(props.deviceId);
  return (
    <DataSaverEntry
      rungs={rungsOf(dataSaver)}
      isLimited={dataSaver?.isNetworkLimited === true}
      limitedNetworkCapKbps={capOf(dataSaver)}
      onOpen={props.onOpen}
    />
  );
}

/**
 * Data saver's pop-up over the receiver, as the player's looks: each choice PUT on the receiver's
 * device and read again after; a change not kept says why in it, a network the core has not seen the
 * receiver at since it started in words of its own.
 */
function RemoteDataSaverDialog(props: {
  readonly deviceId: number;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const { deviceId } = props;
  const [dataSaver, reload] = useDeviceDataSaver(deviceId);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const change = (asked: Parameters<typeof setMyDeviceDataSaver>[2]): void => {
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
  const isLimited = dataSaver?.isNetworkLimited === true;
  return (
    <DataSaverChoices
      rungs={rungsOf(dataSaver)}
      isLimited={isLimited}
      isRemembered={isLimited && dataSaver.isNetworkNamed}
      limitedNetworkCapKbps={capOf(dataSaver)}
      onMarkLimited={(isNetworkLimited) => {
        change({ isNetworkLimited });
      }}
      onChoose={(kbps) => {
        change({ limitedNetworkCapKbps: kbps ?? 0 });
      }}
      onClose={props.onClose}
      problem={problem}
    />
  );
}
