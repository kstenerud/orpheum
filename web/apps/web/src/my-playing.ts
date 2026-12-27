// SPDX-License-Identifier: MPL-2.0

/**
 * What each of the person's devices with a film open plays, playing or paused, and where (GET
 * /me/playing, D872 §1), which the pill's sheet lists under Playing and any of which this device
 * takes over (take-over.ts); and the device's own session as a take over hands it here. Free of the
 * casting code, as every page reads it again (page-live.ts) and the home page loads none
 * (home-imports.test.ts).
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import type { OwnSession } from "@orpheum/sdk/live-messages";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { dataOrThrow } from "./problem.ts";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { useServices } from "./services.ts";
import { readAgain, useResource, type Resource } from "./use-resource.ts";

/** One of the person's devices with a film open, as the server says it plays (D872 §1). */
export type DevicePlaying = components["schemas"]["DevicePlayingBody"];

/** The tab's one key for what the person's devices play (D480 §3). */
const myPlayingKey = "my-playing";

/** What each of the person's devices with a film open plays, this one among them. */
async function listMyPlaying(api: Api): Promise<DevicePlaying[]> {
  return dataOrThrow(await api.GET("/me/playing")).devices;
}

/**
 * What each of the person's devices with a film open plays, this one first, the others in the
 * server's order, and how to read it again; every reader shows what the tab last read, which a
 * change the server tells reads again (useReadsMyPlayingAgainAsItChanges).
 */
export function useMyPlaying(): [Resource<DevicePlaying[]>, () => void] {
  const { api } = useServices();
  return useResource(myPlayingKey, () => listMyPlaying(api));
}

/**
 * Reads what the person's devices play again each time the server says it changed (changes,
 * LiveSnapshot.playingChanges): a film put on, paused or closed on any of them shows in every sheet
 * open, with no reload (D872 §1).
 */
export function useReadsMyPlayingAgainAsItChanges(changes: number): void {
  const { api } = useServices();
  const readMyPlayingAgain = useCallback(() => {
    readAgain(myPlayingKey, () => listMyPlaying(api));
  }, [api]);
  useEffect(() => {
    if (changes > 0) {
      readMyPlayingAgain();
    }
  }, [changes, readMyPlayingAgain]);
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
