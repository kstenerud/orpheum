// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import { ListOption } from "./list-box.tsx";
import { useMyDevices } from "./my-devices.ts";
import { NameThisScreenDialog } from "./name-this-screen.tsx";
import { useLive } from "./page-live.ts";
import { useIsGuest } from "./play-guest.ts";

/**
 * ⚙'s Rename this screen… on the cast's remote (D817 §1): its entry for the menu and its dialog,
 * drawn outside the menu. Offered where the screen taking the cast is one of the person's own devices,
 * listed among them as ⚙ opens: not a guest receiver's (a Chromecast, which keeps its own name), nor
 * on a guest's remote, refused the person's routes (D469 §4). Its dialog is the one D773 §4 built,
 * renaming the device as Your devices does (D752 §6).
 */
export function useRenameFromTheRemote(): {
  readonly entry: JSX.Element | null;
  readonly dialog: JSX.Element | null;
} {
  const [renaming, setRenaming] = useState<Device | undefined>(undefined);
  const isGuest = useIsGuest();
  const { sending } = useLive();
  const receiverDeviceId = sending?.receiverDeviceId ?? 0;
  if (isGuest || sending?.isGuestReceiver === true || receiverDeviceId === 0) {
    return { entry: null, dialog: null };
  }
  return {
    entry: <RenameScreenEntry deviceId={receiverDeviceId} onOpen={setRenaming} />,
    dialog:
      renaming === undefined ? null : (
        <NameThisScreenDialog
          device={renaming}
          onClose={() => {
            setRenaming(undefined);
          }}
        />
      ),
  };
}

/** ⚙'s Rename this screen…, where the device deviceId is listed among the person's; else nothing. */
function RenameScreenEntry(props: {
  readonly deviceId: number;
  readonly onOpen: (device: Device) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const [devices] = useMyDevices();
  const device =
    devices.state === "loaded"
      ? devices.value.find((each) => each.id === props.deviceId)
      : undefined;
  if (device === undefined) {
    return null;
  }
  return (
    <ListOption
      onChoose={() => {
        props.onOpen(device);
      }}
    >
      {t("cast.nameThisScreen.open")}
    </ListOption>
  );
}
