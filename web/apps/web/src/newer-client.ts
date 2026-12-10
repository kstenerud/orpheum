// SPDX-License-Identifier: MPL-2.0

/**
 * A page left open across an update reloads itself, once, when a screen's code it had not loaded
 * yet is no longer served: the newer client's files have other names, and the old page asked for
 * "/assets/title-D5G0YPLU.js" and said "This page could not load" (the owner's Mac, staging,
 * 2026-10-29). A reload brings the newer client, at the same address. It happens only when the cause
 * is a newer client being served, and once per build of the page in a tab, so a reload that did not
 * help shows the page that says so, as does any other cause.
 */

import {
  reportFailure,
  reportUnknownKey,
  reportUnknownKeyOfUnknownAge,
  type Api,
  type UnknownKeyChannel,
} from "@orpheum/sdk";

import { clientScriptHeader, pageUpdateWatch, type UpdateWatch } from "./app-update.ts";
import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { keptClientFiles } from "./client-files.ts";
import { leaveReloadNote, takeReloadNote } from "./reload-note.ts";

/** What a page knows of the client the server serves, for a screen whose code did not load. */
export interface NewerClient {
  /** The script of the client this page runs; none for a development page, which never reloads. */
  readonly ownScript: string | undefined;
  /**
   * Whether the server serves a client other than this page's, asked of it now when not yet known;
   * undefined where the asking had no answer naming the client served, so nothing is known.
   */
  readonly isServed: () => Promise<boolean | undefined>;
  /**
   * Whether the client's files the loader last named to the worker (D308) name some files but not
   * path: the client that names it is not the one served there any more.
   */
  readonly isLeftOutByWorker: (path: string) => Promise<boolean>;
  /** The tab's storage, where the build the page last reloaded from is kept. */
  readonly storage: () => StringStorage;
  readonly reload: () => void;
}

/** The tab's key for the build of the client the page last reloaded from for a screen's code. */
const reloadedFromKey = "orpheum.screenCode.reloadedFrom";

/** The client this page asks of, set as the app mounts; none in a test that sets none. */
let pageNewerClient: NewerClient | undefined;

/** Sets what this page asks of the client served, for a screen whose code does not load. */
export function watchForNewerClient(client: NewerClient | undefined): void {
  pageNewerClient = client;
}

/** The newer client a page reaches by api, running ownScript, as the update watch learns it. */
export function newerClientOver(
  api: Api,
  ownScript: string | undefined,
  watch: UpdateWatch = pageUpdateWatch,
): NewerClient {
  return {
    ownScript,
    isServed: async () => {
      if (watch.isOutdated()) {
        return true;
      }
      // Every answer names the client served (app-update.ts): the health check is the lightest.
      const asked = await api.GET("/health").catch(() => undefined);
      if (watch.isOutdated()) {
        return true;
      }
      // An asking that failed, or an answer of something before the server, names no client.
      return asked?.response.headers.has(clientScriptHeader) === true ? false : undefined;
    },
    isLeftOutByWorker: async (path) => {
      if (!("caches" in window)) {
        return false;
      }
      try {
        const files = await keptClientFiles(window.caches, (note) => {
          reportFailure(note, "Orpheum:");
        });
        return files.size > 0 && !files.has(path);
      } catch (error: unknown) {
        reportFailure(
          `the client's files' kept list could not be read: ${String(error)}`,
          "Orpheum:",
        );
        return false;
      }
    },
    storage: tabStorage,
    reload: () => {
      watch.beforeReload();
      window.location.reload();
    },
  };
}

/** The client's file a failed import names, "assets/title-D5G0YPLU.js", where it names one. */
export function assetNamedBy(reason: string): string | undefined {
  return /\/(assets\/[\w.-]+\.js)\b/u.exec(reason)?.[1];
}

/**
 * Reloads the page for a screen's code that did not load, for reason, when a newer client is served
 * and this tab has not reloaded from this page's build for it yet; whether it did. Never under a
 * loader whose page no worker controls: there the worker, not the client, is missing.
 */
export async function reloadsForNewerClient(
  failed: { readonly screen: string; readonly reason: string },
  worker: { readonly isUnderLoader: boolean; readonly isControlled: boolean },
  client: NewerClient | undefined = pageNewerClient,
): Promise<boolean> {
  const ownScript = client?.ownScript;
  if (client === undefined || ownScript === undefined) {
    return false;
  }
  if (worker.isUnderLoader && !worker.isControlled) {
    return false;
  }
  const storage = client.storage();
  if (storage.getItem(reloadedFromKey) === ownScript) {
    return false;
  }
  const why = await newerClientWhy(client, failed.reason);
  if (why === undefined) {
    return false;
  }
  storage.setItem(reloadedFromKey, ownScript);
  leaveReloadNote(
    storage,
    `the page reloaded for a newer client, once: the code of the ${failed.screen} screen did not load (${failed.reason}); ${why}; the page ran ${ownScript}`,
  );
  client.reload();
  return true;
}

/** Why the client served is newer than the page's, if it is. */
async function newerClientWhy(client: NewerClient, reason: string): Promise<string | undefined> {
  if ((await client.isServed()) === true) {
    return "the server serves another client";
  }
  const asset = assetNamedBy(reason);
  if (asset !== undefined && (await client.isLeftOutByWorker(asset))) {
    return `the client's files the service worker holds no longer name ${asset}`;
  }
  return undefined;
}

/**
 * Answers a key the core refused in a Watch Together message, unknownKey (D670), or in a live
 * connection's (D673), channel saying which, once per key on the page (the SDK's heardUnknownKey):
 * where a newer client is served, asked of the server now, the page
 * update watch knows it, and the page loads that client as every out-of-date page does, at once
 * where nothing plays and as its person leaves the film where one does, saying so meanwhile
 * (reload-when-outdated.tsx); never more than that watch reloads. Where this page is the client the
 * server serves, or a development page, the key is a bug in this client, and reported as one. Where
 * the server could not be asked (its health check failed), the key is reported with that said, and
 * as no bug: the page may be the older.
 */
export async function answerUnknownKey(
  key: string,
  client: NewerClient | undefined = pageNewerClient,
  channel: UnknownKeyChannel = "together",
): Promise<void> {
  const isNewerServed = client?.ownScript === undefined ? false : await client.isServed();
  if (isNewerServed === true) {
    return;
  }
  if (isNewerServed === undefined) {
    // Not known to be this client's bug: a page left open across an update may be the older.
    reportUnknownKeyOfUnknownAge(key, channel);
    return;
  }
  reportUnknownKey(
    key,
    client?.ownScript === undefined
      ? "this page is a development page"
      : `this page runs the client the server serves, ${client.ownScript}`,
    channel,
  );
}

/**
 * How a Watch Together connection whose hello the core refused for a key (endReason unknownKey) ends
 * for this page, asked of the server which client it serves (D672 §2): a page older than the client
 * served, or one that could not ask, ends as a page of another version does ("versionMismatch"),
 * reloading once in the tab; the page of the client served, or a development page, ends for the key
 * ("unknownKey"), a bug in this client that no reload mends, said as such and reloading nothing
 * (D672 §3). The key itself is reported once on the page, by answerUnknownKey.
 */
export async function endForRefusedKey(
  client: NewerClient | undefined = pageNewerClient,
): Promise<"versionMismatch" | "unknownKey"> {
  if (client?.ownScript === undefined) {
    return "unknownKey";
  }
  return (await client.isServed()) === false ? "unknownKey" : "versionMismatch";
}

/** The tab's key marking that the page reloaded once for the core refusing its Watch Together version. */
const reloadedForVersionKey = "orpheum.together.reloadedForVersion";

/**
 * Reloads the page, once in the tab, as the core refuses its Watch Together messages for their
 * version (versionMismatch, cut-a §5.1): the page is older than the core it talks to, left open
 * across an update, and a reload fetches the client that speaks the core's version. Whether it did:
 * refused again after that reload, or where the tab keeps nothing (a private window, which would
 * reload for ever), it does not, and the page says it is older than the server where the
 * connection's other ends are said. A connection welcomed clears the mark (forgetProtocolVersionReload),
 * so a later update reloads again.
 */
export function reloadsForProtocolVersion(
  storage: StringStorage = tabStorage(),
  reload: () => void = reloadForNewerClient,
): boolean {
  if (storage.getItem(reloadedForVersionKey) !== null) {
    return false;
  }
  storage.setItem(reloadedForVersionKey, "1");
  if (storage.getItem(reloadedForVersionKey) === null) {
    return false; // kept nothing: a reload would find no mark, and reload again
  }
  leaveReloadNote(
    storage,
    "the page reloaded, once: the core refused its Watch Together messages for their protocol version",
  );
  reload();
  return true;
}

/** Forgets that the page reloaded for its Watch Together version, its connection welcomed. */
export function forgetProtocolVersionReload(storage: StringStorage = tabStorage()): void {
  storage.removeItem(reloadedForVersionKey);
}

/** Loads the page again, for the client the core serves now. */
function reloadForNewerClient(): void {
  pageUpdateWatch.beforeReload();
  window.location.reload();
}

/**
 * Tells the core's log, once, what the page before this one reloaded for, if it did: for a newer
 * client, or for its part's code that did not load (part-load.ts).
 */
export function reportReloadNote(storage: StringStorage = tabStorage()): void {
  const note = takeReloadNote(storage);
  if (note !== undefined) {
    reportFailure(note);
  }
}
