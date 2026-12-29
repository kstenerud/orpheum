// SPDX-License-Identifier: MPL-2.0

/**
 * The session sheet's Local devices as data (D875; plans/local-devices.md §1–§5): its rows, in an
 * order kept while the sheet is open; which buttons each device's details offer (§3); and which of
 * them ask first (§5). Pure: the views (local-devices-list.tsx, local-device-details.tsx) draw it,
 * and local-devices-here.ts says what this device knows.
 */

import type { CastSending } from "@orpheum/sdk/live-messages";

import { playingOf, shownNameOf, type DevicePlaying, type LocalDevice } from "./my-playing.ts";

/** The kind of device a row is, its icon's (§1.1). */
export type DeviceKind = "orpheum" | "googleCast" | "airPlay";

/** A film as a row and details draw it. */
export interface ShownFilm {
  readonly fileId: number;
  readonly title: string;
  readonly posterSha256?: string | undefined;
  readonly stillSha256?: string | undefined;
  readonly positionMs: number;
  /** 0 where not known. */
  readonly durationMs: number;
  readonly isPlaying: boolean;
  /**
   * The film this device last played, on no screen: the idle bar's (D787 §1), which the row shows
   * as the bar does, Idle, until the bar's × takes it out (the owner, 2026-12-29).
   */
  readonly isIdle?: true | undefined;
}

/** Where a device's film goes beyond it: on the receiver it casts to, or from the sender casting to it. */
interface CastLink {
  readonly way: "on" | "from";
  readonly name: string;
}

/** The cast this device takes, as its live connection says. */
interface Receiving {
  readonly castId: number;
  readonly fromDeviceId: number;
  readonly fromDeviceName: string;
}

/** What this device knows of itself, as the tab has it, not the core's list (§1). */
export interface Here {
  /** The film open here: one it plays, casts or takes a cast of. */
  readonly film: ShownFilm | undefined;
  /** The film this device last played, where it has no other: shown on its row alone, Idle. */
  readonly lastPlayed: ShownFilm | undefined;
  readonly sending: CastSending | undefined;
  /** The receiver of sending waits for a press on its own remote, taken or not (D468 §2). */
  readonly isReceiverWaitingForOK: boolean;
  readonly receiving: Receiving | undefined;
  readonly isOnAirPlay: boolean;
  /** A guest in a Watch Together session on this device: takes over nothing (§1.6). */
  readonly isGuest: boolean;
  /** While this device hosts Watch Together, its guests' names, joined; undefined with none (§6). */
  readonly guests: string | undefined;
}

/** One row of Local devices. */
export interface DeviceRow {
  /** Steady while the sheet is open, by which its place is kept. */
  readonly key: string;
  readonly kind: DeviceKind;
  /** The device's name with its number (§1.2); "" for this device, whose words say it. */
  readonly name: string;
  readonly isThisDevice: boolean;
  readonly film: ShownFilm | undefined;
  readonly link: CastLink | undefined;
  /**
   * How a cast this device sends starts: waiting for a press on the receiver's own remote, taken or
   * not (D468 §2), or connecting while not yet taken; undefined for neither.
   */
  readonly starting: "connecting" | "waitingForOK" | undefined;
  /** The core's entry for it; none for This device drawn by the tab, nor for AirPlay. */
  readonly device: LocalDevice | undefined;
}

/** What a device's details offer (§3). */
export type Action =
  | "takeOverCast"
  | "moveHere"
  | "moveTo"
  | "castTo"
  | "stopCasting"
  | "stopCastingHere"
  | "airPlayControls";

/** The key of This device's row. */
export const hereKey = "here";

/** The name AirPlay's row and a receiver on AirPlay go by: a page never learns which it is (§1.1). */
export const airPlayName = "AirPlay";

/** A device's film as a row draws it. */
function shownFilmOf(device: LocalDevice): ShownFilm | undefined {
  const { film } = device;
  return film === undefined
    ? undefined
    : {
        fileId: film.fileId,
        title: film.filmName,
        posterSha256: film.posterSha256,
        stillSha256: film.stillSha256,
        positionMs: film.positionMs,
        durationMs: film.durationMs,
        isPlaying: film.isPlaying,
      };
}

/** Where a device's film goes beyond it, by the core's word. */
function linkOf(device: LocalDevice): CastLink | undefined {
  const { receiver, sender } = device;
  if (receiver !== undefined) {
    const name = receiver.kind === "airPlay" ? airPlayName : (receiver.name ?? "");
    return name === "" ? undefined : { way: "on", name };
  }
  return sender === undefined ? undefined : { way: "from", name: sender.name };
}

/** Where this device's film goes: on AirPlay, on its receiver, or from its sender. */
function hereLink(here: Here): CastLink | undefined {
  const { sending, receiving } = here;
  if (here.isOnAirPlay) {
    return { way: "on", name: airPlayName };
  }
  if (sending !== undefined) {
    return { way: "on", name: sending.receiverName };
  }
  return receiving === undefined ? undefined : { way: "from", name: receiving.fromDeviceName };
}

/**
 * How the cast this device sends starts (DeviceRow's starting): waiting for OK while its receiver
 * waits for its press, taken or not, as one reloaded mid-cast does (D468 §2; the owner, 2026-12-28,
 * where its row said Paused on it); connecting while not yet taken.
 */
function startingOf(here: Here): DeviceRow["starting"] {
  if (here.sending === undefined) {
    return undefined;
  }
  if (here.isReceiverWaitingForOK) {
    return "waitingForOK";
  }
  return here.sending.isAccepted ? undefined : "connecting";
}

/** This device's row, from what the tab knows (§1). */
function hereRow(here: Here): DeviceRow {
  return {
    key: hereKey,
    kind: "orpheum",
    name: "",
    isThisDevice: true,
    film: here.film ?? here.lastPlayed,
    link: hereLink(here),
    starting: startingOf(here),
    device: undefined,
  };
}

/**
 * Local devices' rows in their first order (§1): This device, then the other devices with a film
 * open, then the idle ones, each in the core's order. The device this one casts to has no row, nor
 * AirPlay while this device plays on it: This device's says where its film plays, and offers its Stop
 * casting or AirPlay controls (the owner, 2026-12-28).
 */
export function rowsOf(listed: readonly LocalDevice[], here: Here): DeviceRow[] {
  const others = listed
    .filter((each) => !each.isThisDevice && each.deviceId !== here.sending?.receiverDeviceId)
    .map((device): DeviceRow => ({
      key: `device-${String(device.deviceId)}`,
      kind: device.kind,
      name: shownNameOf(device),
      isThisDevice: false,
      film: shownFilmOf(device),
      link: linkOf(device),
      starting: undefined,
      device,
    }));
  return [
    hereRow(here),
    ...others.filter((row) => row.film !== undefined),
    ...others.filter((row) => row.film === undefined),
  ];
}

/**
 * Rows in the order shown before (shownKeys), so none changes place while the sheet is open (§1): a
 * device that goes away leaves its place, the others close up, and one new comes at the end.
 */
export function keptOrder(shownKeys: readonly string[], rows: readonly DeviceRow[]): DeviceRow[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const kept = shownKeys.flatMap((key) => {
    const row = byKey.get(key);
    return row === undefined ? [] : [row];
  });
  const isShown = new Set(shownKeys);
  return [...kept, ...rows.filter((row) => !isShown.has(row.key))];
}

/**
 * The device whose film a press on row moves: the sender of the cast it takes where that is listed
 * ("as its sender", §3), else the device itself.
 */
function senderOrSelf(row: DeviceRow, listed: readonly LocalDevice[]): LocalDevice | undefined {
  const sender = row.device?.sender;
  const listedSender =
    sender === undefined ? undefined : listed.find((each) => each.deviceId === sender.deviceId);
  return listedSender ?? row.device;
}

/** The film a press on row moves, as a move names it (take-over.ts); none where it has none. */
export function movedOf(row: DeviceRow, listed: readonly LocalDevice[]): DevicePlaying | undefined {
  const from = senderOrSelf(row, listed);
  return from === undefined
    ? undefined
    : playingOf(listed).find((each) => each.deviceId === from.deviceId);
}

/** The name of the device whose film a press on row moves: its sender's where listed, else its own. */
export function movedFromOf(row: DeviceRow, listed: readonly LocalDevice[]): string {
  const from = senderOrSelf(row, listed);
  return from === undefined || from === row.device ? row.name : shownNameOf(from);
}

/** This device's own buttons (§3's last three rows). */
function hereActions(here: Here): Action[] {
  if (here.sending !== undefined) {
    return ["stopCasting"];
  }
  return here.receiving === undefined ? [] : ["stopCastingHere"];
}

/**
 * The buttons that move another device's film (§3): Take over cast where its cast can follow, never
 * an AirPlay one; Move here; Move to while this device casts and takes no cast (D809); none for a
 * seat (§1.6), nor for a guest here.
 */
function moveActions(moved: DevicePlaying, here: Here): Action[] {
  if (moved.isSeat || here.isGuest) {
    return [];
  }
  const { receiver } = moved;
  const canTakeOverCast = receiver?.canFollow === true && receiver.kind !== "airPlay";
  const isCasting = here.sending !== undefined && here.receiving === undefined;
  return [
    ...(canTakeOverCast ? (["takeOverCast"] as const) : []),
    "moveHere",
    ...(isCasting ? (["moveTo"] as const) : []),
  ];
}

/**
 * Which buttons row's details offer (§3, §3.1, §3.2), in the order drawn: AirPlay controls alone
 * while this device plays on AirPlay; Move here alone for the device casting to this one; else the moves of its film, then Cast to where the
 * core says it can take a cast now.
 */
export function actionsOf(row: DeviceRow, here: Here, listed: readonly LocalDevice[]): Action[] {
  if (here.isOnAirPlay || row.kind === "airPlay") {
    return ["airPlayControls"];
  }
  if (row.isThisDevice) {
    return hereActions(here);
  }
  const { device } = row;
  return device === undefined ? [] : otherActions(row, device, { here, listed });
}

/** The buttons another device's details offer (§3), but while this device plays on AirPlay. */
function otherActions(
  row: DeviceRow,
  device: LocalDevice,
  { here, listed }: { readonly here: Here; readonly listed: readonly LocalDevice[] },
): Action[] {
  const moved = movedOf(row, listed);
  const moves = moved === undefined ? [] : moveActions(moved, here);
  if (here.receiving?.fromDeviceId === device.deviceId) {
    return moves.filter((each) => each === "moveHere");
  }
  return [...moves, ...(device.canCastTo ? (["castTo"] as const) : [])];
}

/** Whether a row is a button: whether its details offer anything (§1). */
export function isPressable(row: DeviceRow, here: Here, listed: readonly LocalDevice[]): boolean {
  return actionsOf(row, here, listed).length > 0;
}

/**
 * Whether a press of action asks first (§5): only where another film would stop. Cast to, where the
 * device has a film open; Take over cast and Move here, where this one has; Move to and Stop casting,
 * where the receiver has; Stop casting here, as ever; AirPlay controls, never.
 */
export function asks(action: Action, row: DeviceRow, here: Here): boolean {
  const asking: Record<Action, boolean> = {
    castTo: row.film !== undefined,
    takeOverCast: here.film !== undefined,
    moveHere: here.film !== undefined,
    moveTo: (here.sending?.fileId ?? 0) !== 0,
    stopCasting: (here.sending?.fileId ?? 0) !== 0,
    stopCastingHere: true,
    airPlayControls: false,
  };
  return asking[action];
}
