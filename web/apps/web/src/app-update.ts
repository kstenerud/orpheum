// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import { useEffect, useSyncExternalStore } from "react";

import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { discoveryClientApiOf } from "./discovery-page.ts";
import { markReload, mayReloadFrom, type ReloadReason } from "./reload-mark.ts";

/** A watcher of every request and answer the API makes. */
type Middleware = Parameters<Api["use"]>[0];

/** The header each answer names the server's web client's script in (api.ClientScriptHeader). */
export const clientScriptHeader = "X-Orpheum-Client";

/**
 * The built client's own script on page, "index-DCLi77_b.js"; undefined for a development page, and
 * for a discovery's page, whose client the discovery serves and not the core: the core's answers name
 * the core's own client, which a reload of the discovery's page never brings, and the reload the
 * difference set off at sign-in cancelled every request under way (the owner, 2026-10-15).
 */
export function ownScriptOf(page: Pick<Document, "querySelector">): string | undefined {
  if (discoveryClientApiOf(page) !== "") {
    return undefined;
  }
  return builtScriptOf(page);
}

/**
 * The built client's script on page, wherever it is served: under a discovery's loader, which runs
 * the core's own client (D308), the core's answers name the very script the page runs, the one the
 * loader added (by its "?client" address, mountClient), never the loader's own. The loader's was
 * taken for it: after a core's update its answers named another, and the page reloaded once for
 * nothing, showing the connecting page and the home page twice (the owner, staging, 2026-10-18).
 */
export function builtScriptOf(page: Pick<Document, "querySelector">): string | undefined {
  const entry = (
    page.querySelector('script[type="module"][src^="/assets/index-"][src$="?client"]') ??
    page.querySelector('script[type="module"][src^="/assets/index-"]')
  )?.getAttribute("src");
  return /^\/assets\/(index-[A-Za-z0-9_-]+\.js)(\?client)?$/u.exec(entry ?? "")?.[1];
}

/** Whether this page is out of date, learned from the answers it watches, told to listeners. */
export interface UpdateWatch {
  readonly isOutdated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** Takes the client an answer named, served, null for none, against the page's own, ownScript. */
  readonly noteServed: (ownScript: string | undefined, served: string | null) => void;
  /**
   * Watches every answer for the server's client being other than this page's own, ownScript: a
   * tab left open across an update kept running a bug fixed under it (the owner, 2026-10-08:
   * "Maybe the client should send its version and then force a reload if there's a mismatch?"). A
   * development page, with no built script, is never out of date.
   */
  readonly middleware: (ownScript: string | undefined) => Middleware;
  /**
   * Notes that the core refused a hello of the page running ownScript for its version (D675 §9): the
   * page is out of date as for a newer client served, and reloads as such a page does, never under a
   * film. Whether it will reload: not where the tab's one mark holds it (reload-mark.ts), a page that
   * reloaded from this build already, a page with no build of the core's own or a tab that keeps
   * nothing; there the page says why it cannot connect instead.
   */
  readonly noteHelloRefused: (ownScript: string | undefined, why: string) => boolean;
  /**
   * Marks, in the tab's one mark (reload-mark.ts), that the page reloads for what made it out of
   * date, so the page that loads next, the same build where a reload cannot bring another, as on a
   * page a stale cache serves, reloads no more (2026-10-14). Leaves the page that loads next a note
   * of why, for the core's log (reload-note.ts): a reload for an update was told nowhere.
   */
  readonly beforeReload: () => void;
}

/** What made a page out of date: the build it runs, and why, for the mark and the core's log. */
interface OutdatedBy {
  readonly own: string;
  readonly reason: ReloadReason;
  readonly note: string;
}

/** A watch of whether a page is out of date; storage is the tab's, where it keeps its one reload mark. */
export function createUpdateWatch(storage: () => StringStorage = tabStorage): UpdateWatch {
  let outdatedBy: OutdatedBy | undefined;
  const listeners = new Set<() => void>();
  const outdate = (by: OutdatedBy): boolean => {
    if (outdatedBy !== undefined) {
      return true;
    }
    if (!mayReloadFrom(storage(), by.own, by.reason)) {
      return false;
    }
    outdatedBy = by;
    for (const listener of listeners) {
      listener();
    }
    return true;
  };
  const noteServed = (ownScript: string | undefined, served: string | null): void => {
    if (ownScript === undefined || served === null || served === ownScript) {
      return;
    }
    outdate({
      own: ownScript,
      reason: `clientServed ${served}`,
      note: `the page reloaded, once: the core serves a newer client, ${served}, than the page's own, ${ownScript}`,
    });
  };
  return {
    isOutdated: () => outdatedBy !== undefined,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    noteServed,
    middleware: (ownScript) => ({
      onResponse({ response }) {
        noteServed(ownScript, response.headers.get(clientScriptHeader));
        return undefined;
      },
    }),
    noteHelloRefused: (ownScript, why) =>
      ownScript !== undefined &&
      outdate({
        own: ownScript,
        reason: "refusedHello",
        note: `the page reloaded, once: ${why}; the page ran ${ownScript}`,
      }),
    beforeReload: () => {
      if (outdatedBy !== undefined) {
        markReload(storage(), {
          build: outdatedBy.own,
          reason: outdatedBy.reason,

          note: outdatedBy.note,
        });
      }
    },
  };
}

/** This page's watch. */
export const pageUpdateWatch: UpdateWatch = createUpdateWatch();

/**
 * Whether the page's client is out of date, reloading it at once when it is and nothing plays on
 * the screen (ReloadWhenOutdated): the playing screen waits, and reloads as its person leaves it.
 */
export function useReloadsWhenSafe(page: {
  readonly watch: UpdateWatch;
  readonly isPlayingScreen: boolean;
  readonly reload?: (() => void) | undefined;
}): boolean {
  const { watch, isPlayingScreen } = page;
  const reload = page.reload ?? reloadPage;
  const isOutdated = useSyncExternalStore(watch.subscribe, watch.isOutdated, watch.isOutdated);
  useEffect(() => {
    if (isOutdated && !isPlayingScreen) {
      watch.beforeReload();
      reload();
    }
  }, [isOutdated, isPlayingScreen, reload, watch]);
  return isOutdated;
}

/** Loads the page again, with the server's client. */
function reloadPage(): void {
  window.location.reload();
}
