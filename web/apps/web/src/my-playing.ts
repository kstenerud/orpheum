// SPDX-License-Identifier: MPL-2.0

/**
 * The person's devices this one lists, on its network (GET /me/local-devices, D875 §7 item 1): each
 * with whether a cast goes to it now, the film open on it and where it plays, which the pill's sheet
 * lists under Playing and any of which this device takes over (take-over.ts); and the device's own
 * session as a take over hands it here. Free of the casting code, as every page reads it again
 * (page-live.ts) and the home page loads none (home-imports.test.ts).
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import type { OwnSession } from "@orpheum/sdk/live-messages";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { dataOrThrow } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { useServices } from "./services.ts";
import { readAgain, useResource } from "./use-resource.ts";

/** One of the person's devices this one lists, as the server says (D875 §7 item 1). */
export type LocalDevice = components["schemas"]["LocalDeviceBody"];

/** What a move was shown, by which the core refuses it where that changed since (D875 §5). */
type HereShown = components["schemas"]["HereShownBody"];

/**
 * One of the person's devices with a film open, as the server says it plays (D872 §1): the film, the
 * device's name with its number (D875 §11), and what a move of it names as shown (D875 §5).
 */
export type DevicePlaying = components["schemas"]["DeviceFilmBody"] &
  Pick<LocalDevice, "deviceId" | "isThisDevice" | "lastSeenAtMs" | "receiver"> & {
    readonly deviceName: string;
    readonly shown: HereShown;
  };

/** The tab's one key for the person's devices this one lists (D480 §3). */
const localDevicesKey = "local-devices";

async function listLocalDevices(api: Api): Promise<LocalDevice[]> {
  return dataOrThrow(await api.GET("/me/local-devices")).devices;
}

/**
 * The person's devices this one lists, this one among them, in the server's order, and how to read
 * them again; every reader shows what the tab last read, which a change the server tells reads again
 * (useReadsMyPlayingAgainAsItChanges).
 */
export function useLocalDevices(): [Resource<LocalDevice[]>, () => void] {
  const { api } = useServices();
  return useResource(localDevicesKey, () => listLocalDevices(api));
}

/** A device's name as a person sees it: "Pixel (2)" for the second of its name (D875 §11). */
export function shownNameOf(device: Pick<LocalDevice, "name" | "nameNumber">): string {
  return device.nameNumber === undefined
    ? device.name
    : `${device.name} (${String(device.nameNumber)})`;
}

/** What a move names as shown: the film, and each cast that is (0 or none for none, D875 §5). */
function shownOf(fileId: number, castId?: number, myCastId?: number): HereShown {
  return {
    fileId,
    ...(castId === undefined ? {} : { castId }),
    ...(myCastId === undefined ? {} : { myCastId }),
  };
}

/**
 * Of listed, the devices with a film open, each with what a move of it names as shown (D875 §5): its
 * film, the cast it sends, and the cast this device sends, to the receiver it plays on or to another
 * device of the person's.
 */
export function playingOf(listed: readonly LocalDevice[]): DevicePlaying[] {
  const here = listed.find((each) => each.isThisDevice);
  const myCastId =
    here?.receiver?.castId ??
    listed.find((each) => here !== undefined && each.sender?.deviceId === here.deviceId)?.sender
      ?.castId;
  return listed.flatMap((device): DevicePlaying[] => {
    const { film } = device;
    if (film === undefined) {
      return [];
    }
    return [
      {
        ...film,
        deviceId: device.deviceId,
        deviceName: shownNameOf(device),
        isThisDevice: device.isThisDevice,
        lastSeenAtMs: device.lastSeenAtMs,
        ...(device.receiver === undefined ? {} : { receiver: device.receiver }),
        shown: shownOf(film.fileId, device.receiver?.castId, myCastId),
      },
    ];
  });
}

/**
 * What each of the person's devices this one lists with a film open plays, in the server's order
 * (playingOf); and how to read it again.
 */
export function useMyPlaying(): [Resource<DevicePlaying[]>, () => void] {
  const [listed, reload] = useLocalDevices();
  const playing = useMemo(
    (): Resource<DevicePlaying[]> =>
      listed.state === "loaded" ? { state: "loaded", value: playingOf(listed.value) } : listed,
    [listed],
  );
  return [playing, reload];
}

/**
 * Reads the person's devices this one lists again each time what they are made of changes (changes,
 * any value that differs at each): the server's word that what they play changed or one moved network
 * (LiveSnapshot.playingChanges), and the devices connected and in front, by which a cast goes to one
 * (D875 §7 item 1). A film put on, paused or closed on any of them shows in every sheet open, with no
 * reload (D872 §1).
 */
export function useReadsMyPlayingAgainAsItChanges(changes: string): void {
  const { api } = useServices();
  const last = useRef(changes);
  const readLocalDevicesAgain = useCallback(() => {
    readAgain(localDevicesKey, () => listLocalDevices(api));
  }, [api]);
  useEffect(() => {
    if (changes !== last.current) {
      last.current = changes;
      readLocalDevicesAgain();
    }
  }, [changes, readLocalDevicesAgain]);
}

/**
 * The own session a take over handed this device (D872 §3), in place of the one its live connection
 * handed (inPlaceOf), and the one taken from it by another device's (D872 §5), which it leads no
 * more.
 */
interface Taken {
  readonly adopted?: { readonly own: OwnSession; readonly inPlaceOf: number | undefined };
  readonly lostSessionId?: number;
}

let taken: Taken = {};
/** The own session the live connection last handed this device, which a take over replaces. */
let handedSessionId: number | undefined;
const watchers = new Set<() => void>();

function setTaken(next: Taken): void {
  taken = next;
  for (const watcher of watchers) {
    watcher();
  }
}

function watchTaken(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

function readTaken(): Taken {
  return taken;
}

/**
 * Leads, from now, the own session this device took over from another of the person's (D872 §3), by
 * the credential the take over's answer gave, in place of the one the live connection handed it.
 */
export function adoptOwnSession(own: OwnSession): void {
  setTaken({ adopted: { own, inPlaceOf: handedSessionId } });
}

/**
 * Leads no more the own session another device of the person's took over from this one (D872 §5):
 * the server let this device's hold on it go.
 */
export function loseOwnSession(sessionId: number): void {
  setTaken(
    taken.adopted?.own.sessionId === sessionId ? {} : { ...taken, lostSessionId: sessionId },
  );
}

/**
 * The device's own session, handed by its live connection, as a take over changed it: one taken
 * over here in its place, until the live connection hands another (a new connection hands the one
 * taken over itself); none for one taken from here.
 */
export function useOwnSessionTaken(handed: OwnSession | undefined): OwnSession | undefined {
  const now = useSyncExternalStore(watchTaken, readTaken, readTaken);
  const handedId = handed?.sessionId;
  useEffect(() => {
    handedSessionId = handedId;
  }, [handedId]);
  if (handed === undefined) {
    return undefined;
  }
  if (now.adopted?.inPlaceOf === handed.sessionId) {
    return now.adopted.own;
  }
  return now.lostSessionId === handed.sessionId ? undefined : handed;
}

/** Test-only: forgets every take over, as a page loaded afresh has none. Never called by runtime code. */
function forgetTakenForTests(): void {
  handedSessionId = undefined;
  setTaken({});
}
resetOnEachTestMount(forgetTakenForTests);
