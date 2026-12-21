// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

import { browserStorage } from "./browser-storage.ts";

/**
 * A level from 0 to 1 kept on this device: one value the tab reads, and whoever follows it is told
 * of each change, kept in the browser so the next visit starts at it (the owner, 2026-11-26: "The
 * volume control should persist per-device"). The film's volume (film-volume.ts) and the voices'
 * balance (voices-balance.ts) are each one (D768 §3).
 */
export interface KeptLevel {
  /** The level now, the browser's on the tab's first read. */
  readonly read: () => number;
  /** Sets the level, kept within 0 and 1, and tells whoever follows it. */
  readonly set: (level: number) => void;
  /** Forgets the level read, so the next read is the browser's again: a test's page loaded anew. */
  readonly forgetRead: () => void;
  /** Calls listener whenever the level changes; returns the unsubscribing. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** The level kept under key, unset where the browser keeps none, or something that is no level. */
export function keptLevel(key: string, unset: number): KeptLevel {
  let tabLevel: number | undefined;
  const listeners = new Set<() => void>();
  const fromBrowser = (): number => {
    const kept = browserStorage().getItem(key);
    const level = kept === null || kept.trim() === "" ? Number.NaN : Number(kept);
    return Number.isFinite(level) && level >= 0 && level <= 1 ? level : unset;
  };
  const read = (): number => {
    tabLevel ??= fromBrowser();
    return tabLevel;
  };
  return {
    read,
    set: (level) => {
      const next = Math.min(1, Math.max(0, level));
      if (next === read()) {
        return;
      }
      tabLevel = next;
      browserStorage().setItem(key, String(next));
      for (const listener of listeners) {
        listener();
      }
    },
    forgetRead: () => {
      tabLevel = undefined;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The level, re-rendering as it changes. */
export function useKeptLevel(level: KeptLevel): number {
  return useSyncExternalStore(level.subscribe, level.read, level.read);
}
