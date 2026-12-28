// SPDX-License-Identifier: MPL-2.0

/**
 * The state of the session sheet's Local devices for a person signed in (D875; plans/local-devices.md
 * §1, §2, §1.5): the rows in the order first shown, kept while the sheet is open; the row picked, whose
 * details stand in the sheet's place until it goes; the connection to the core; and the casts the
 * sheet starts, held here so one asked from details goes on as the list comes back.
 */

import type { CastSending } from "@orpheum/sdk/live-messages";
import { useState } from "react";

import { useSettledAsking, type SettledAsking } from "./cast-asking.ts";
import type { CastFilm } from "./cast.ts";
import { useStartsCasts } from "./cast-starts.ts";
import { useGuestCast, type GuestCastWays } from "./google-cast.ts";
import { useHasWaited } from "./has-waited.ts";
import { keptOrder, rowsOf, type DeviceRow, type Here } from "./local-devices.ts";
import { useHere } from "./local-devices-here.ts";
import { useLocalDevices, type LocalDevice } from "./my-playing.ts";
import { useLive } from "./page-live.ts";

/**
 * How long Local devices says it is reconnecting, its rows kept, before it says the server could not
 * be reached (D564 §4, as Cast's menu said it, the owner, 2026-11-27). A justified constant.
 */
export const reconnectingSaidForMs = 30_000;

/** What the Local devices sheet casts with: to a listed device, or through Chrome's picker. */
export interface Casting extends SettledAsking {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly castTo: (row: DeviceRow) => void;
  readonly castToChromecast: (ways: GuestCastWays, showsLog: boolean) => void;
  /** Chrome's picker, where this page offers it. */
  readonly guestCast: GuestCastWays | undefined;
  readonly sending: CastSending | undefined;
}

/** Local devices as the sheet draws it. */
export interface LocalDevicesShown {
  readonly listed: readonly LocalDevice[];
  readonly here: Here;
  readonly rows: readonly DeviceRow[];
  /** The row whose details stand in the sheet's place; none once it goes (§2). */
  readonly picked: DeviceRow | undefined;
  readonly pick: (key: string | undefined) => void;
  /** The live connection is down: rows stay, but cannot be pressed (§1.5). */
  readonly isReconnecting: boolean;
  /** It has been down reconnectingSaidForMs: the server could not be reached. */
  readonly isUnreached: boolean;
  readonly casting: Casting;
}

/** The core's list as last read, kept while a read again is under way or fails. */
function useListedKept(): readonly LocalDevice[] {
  const [listed] = useLocalDevices();
  const [kept, setKept] = useState<readonly LocalDevice[]>([]);
  if (listed.state === "loaded" && listed.value !== kept) {
    setKept(listed.value);
  }
  return listed.state === "loaded" ? listed.value : kept;
}

/** Rows in the order first shown while the sheet is open (keptOrder, §1). */
function useRowsKept(fresh: readonly DeviceRow[]): DeviceRow[] {
  const [shownKeys, setShownKeys] = useState<readonly string[]>([]);
  const rows = keptOrder(shownKeys, fresh);
  const keys = rows.map((row) => row.key);
  if (keys.join(" ") !== shownKeys.join(" ")) {
    setShownKeys(keys);
  }
  return rows;
}

/**
 * Local devices for a person signed in: film, the film a Cast to sends as the sheet was opened with
 * it (the bar's pill); onChromecastPicked, told as Chrome's picker takes a device.
 */
export function useLocalDevicesShown(
  film: () => CastFilm | undefined,
  onChromecastPicked: (() => void) | undefined,
): LocalDevicesShown {
  const listed = useListedKept();
  const { here, castFilm } = useHere(listed, film);
  const rows = useRowsKept(rowsOf(listed, here));
  const [pickedKey, setPickedKey] = useState<string | undefined>(undefined);
  const { isConnected, sending } = useLive();
  const isUnreached = useHasWaited(!isConnected, reconnectingSaidForMs);
  const settledAsking = useSettledAsking();
  const guestCast = useGuestCast();
  const starts = useStartsCasts(castFilm, {
    onAsking: settledAsking.setAsking,
    onStarting: () => {
      settledAsking.setAnswered(undefined);
    },
    onChromecastPicked,
  });
  return {
    listed,
    here,
    rows,
    picked: rows.find((row) => row.key === pickedKey),
    pick: setPickedKey,
    isReconnecting: !isConnected,
    isUnreached,
    casting: {
      ...settledAsking,
      isBusy: starts.isBusy,
      problem: starts.problem,
      castTo: (row) => {
        const { device } = row;
        if (device !== undefined) {
          starts.castTo({ id: device.deviceId, name: row.name });
        }
      },
      castToChromecast: starts.castToChromecast,
      guestCast,
      sending,
    },
  };
}
