// SPDX-License-Identifier: MPL-2.0

/**
 * The film this browser played, which the bar shows (D787 §1–§2): not the server's last played, but
 * what this device started, in the player or on a cast's remote. Every tab of the browser shares it,
 * the latest start winning, each following another's by the storage event; signing out or in anew
 * empties it (session-forgetting.ts), so another account starts with none.
 *
 * It holds the film, never its place: opening it resumes where the server says. Whether it was
 * finished is the server's verdict (playback/watched.go), read as its title's play count: a count
 * above the one it had as it started is a finish, here or on another device, and the bar drops it
 * when next drawn (now-playing-device-film.ts).
 */

import { useSyncExternalStore } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { forgottenWithTheSession } from "./session-forgetting.ts";

/** The key the film is kept under, in every tab's shared storage (client-keys.ts). */
export const deviceFilmKey = "orpheum.film.thisDevice";

/** The film this device played: its file, its title, and the title's play count as it started. */
export interface DeviceFilm {
  readonly fileId: number;
  readonly itemId: number;
  /** The title's play count as the film started; undefined until it was read. */
  readonly playCountAtStart?: number | undefined;
}

/** Those told as the film changes in this tab; another tab's change comes by the storage event. */
const listeners = new Set<() => void>();

/** How many times a film's last report landed in this tab, for the bar to ask the verdict again. */
let reportsLanded = 0;

function told(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** The film storage holds, undefined where it holds none or one no release of this shape wrote. */
export function readDeviceFilm(storage: StringStorage = browserStorage()): DeviceFilm | undefined {
  return filmOf(storage.getItem(deviceFilmKey));
}

function filmOf(text: string | null): DeviceFilm | undefined {
  if (text === null) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text);
    const fileId = numberIn(value, "fileId");
    const itemId = numberIn(value, "itemId");
    if (fileId === undefined || itemId === undefined) {
      return undefined;
    }
    const playCountAtStart = numberIn(value, "playCountAtStart");
    return { fileId, itemId, ...(playCountAtStart === undefined ? {} : { playCountAtStart }) };
  } catch {
    return undefined;
  }
}

/** value's number under key, where it is an object holding one. */
function numberIn(value: unknown, key: string): number | undefined {
  if (typeof value !== "object" || value === null || !(key in value)) {
    return undefined;
  }
  const held: unknown = Reflect.get(value, key);
  return typeof held === "number" ? held : undefined;
}

/** Puts film in the bar of every tab: a start, the latest winning (D787 §2). */
export function putDeviceFilm(film: DeviceFilm, storage: StringStorage = browserStorage()): void {
  storage.setItem(deviceFilmKey, JSON.stringify(film));
  told();
}

/**
 * Empties the bar of this device's film: ×, a finish, a film that can no longer play, or a Watch
 * Together rule (D787 §3, §6). Where fileId is given, only that film: a newer start stays.
 */
export function emptyDeviceFilm(fileId?: number, storage: StringStorage = browserStorage()): void {
  if (fileId !== undefined && readDeviceFilm(storage)?.fileId !== fileId) {
    return;
  }
  storage.removeItem(deviceFilmKey);
  told();
}

/** Tells the bar a film's last report landed, so it asks the server's verdict again (D787 §1). */
export function deviceFilmReported(): void {
  reportsLanded += 1;
  told();
}

forgottenWithTheSession(() => {
  emptyDeviceFilm();
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === deviceFilmKey) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The film's stored text, the snapshot every tab compares. */
function snapshot(): string | null {
  return browserStorage().getItem(deviceFilmKey);
}

/**
 * The film this device played, as every tab holds it, and how many of its last reports landed here
 * (deviceFilmReported), for the bar to ask the verdict again at each.
 */
export function useDeviceFilm(): {
  readonly film: DeviceFilm | undefined;
  readonly reportsLanded: number;
} {
  const text = useSyncExternalStore(subscribe, snapshot, () => null);
  const landed = useSyncExternalStore(
    subscribe,
    () => reportsLanded,
    () => 0,
  );
  return { film: filmOf(text), reportsLanded: landed };
}
