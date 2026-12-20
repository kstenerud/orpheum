// SPDX-License-Identifier: MPL-2.0

/**
 * A page left open across an update reloads itself, once, when a screen's code it had not loaded
 * yet is no longer served: the newer client's files have other names, and the old page asked for
 * "/assets/title-D5G0YPLU.js" and said "This page could not load" (the owner's Mac, staging,
 * 2026-10-29). A reload brings the newer client, at the same address. It happens only when the cause
 * is a newer client being served, and once per build of the page in a tab's one reload mark
 * (reload-mark.ts), so a reload that did not help shows the page that says so, as does any other
 * cause. Whether a newer client is served is asked of the server's health check, whose answer names
 * it (`X-Orpheum-Client`): D675 leaves that header, and this cause, as they were (§4, §5). A hello
 * refused for its key or its version asks nothing of the server (D675 §12).
 */

import type { Api } from "@orpheum/sdk/client";
import type { CompatAnswered, CompatResult } from "@orpheum/sdk/compat";
import { reportFailure } from "@orpheum/sdk/problem";
import { reportUnknownKey, type UnknownKeyChannel } from "@orpheum/sdk/together-unknown-key";

import { clientScriptHeader, pageUpdateWatch, type UpdateWatch } from "./app-update.ts";
import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { keptClientFiles } from "./client-files.ts";
import { forgetReloadFor, markReload, mayReloadFrom } from "./reload-mark.ts";
import { takeReloadNote } from "./reload-note.ts";

/** What a page knows of the client the server serves, and how it asks the core of its version. */
export interface NewerClient {
  /** The script of the client this page runs; none for a page with no build of the core's own. */
  readonly ownScript: string | undefined;
  /**
   * Whether the server serves a client other than this page's, asked of it now when not yet known,
   * for a screen whose code did not load; undefined where the asking had no answer naming the
   * client served, so nothing is known.
   */
  readonly isServed: () => Promise<boolean | undefined>;
  /**
   * Whether the client's files the loader last named to the worker (D308) name some files but not
   * path: the client that names it is not the one served there any more.
   */
  readonly isLeftOutByWorker: (path: string) => Promise<boolean>;
  /** The tab's storage, where its one reload mark is kept (reload-mark.ts). */
  readonly storage: () => StringStorage;
  readonly reload: () => void;
  /** Asks the core D586's message as this page (compat-asked.ts); none where it cannot. */
  readonly askCompat?: (() => Promise<CompatResult>) | undefined;
}

/** The client this page asks of, set as the app mounts; none in a test that sets none. */
let pageNewerClient: NewerClient | undefined;

/** The update watch a hello refused for its version outdates the page by. */
let pageWatch: UpdateWatch = pageUpdateWatch;

/**
 * Sets what this page asks of the client served, for a screen whose code does not load, and the
 * update watch a refused hello outdates it by: the page's own, but in a test.
 */
export function watchForNewerClient(
  client: NewerClient | undefined,
  watch: UpdateWatch = pageUpdateWatch,
): void {
  pageNewerClient = client;
  pageWatch = watch;
}

/**
 * The newer client a page reaches by api, running ownScript, as by.watch (the page's own by
 * default) learns it; by.askCompat asks the core D586's message as this page.
 */
export function newerClientOver(
  api: Api,
  ownScript: string | undefined,
  by: {
    readonly askCompat?: () => Promise<CompatResult>;
    readonly watch?: UpdateWatch;
  } = {},
): NewerClient {
  const { askCompat, watch = pageUpdateWatch } = by;
  return {
    ownScript,
    askCompat,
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
 * and the tab's one mark (reload-mark.ts) does not hold this page's build; whether it did. Never under
 * a loader whose page no worker controls: there the worker, not the client, is missing.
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
  if (!mayReloadFrom(client.storage(), ownScript, "screenCode")) {
    return false;
  }
  const why = await newerClientWhy(client, failed.reason);
  if (why === undefined) {
    return false;
  }
  markReload(client.storage(), {
    build: ownScript,
    reason: "screenCode",
    note: `the page reloaded for a newer client, once: the code of the ${failed.screen} screen did not load (${failed.reason}); ${why}; the page ran ${ownScript}`,
  });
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
 * the core heard the page's hello, so it speaks the page's protocol version, and a key it does not
 * know is a bug in this client, reported as one; nothing is asked of the server (D675 §12).
 */
export function answerUnknownKey(
  key: string,
  channel: UnknownKeyChannel,
  client: NewerClient | undefined = pageNewerClient,
): void {
  const page =
    client?.ownScript === undefined
      ? "this page has no build of the core's own"
      : `this page runs ${client.ownScript}`;
  reportUnknownKey(key, `the core speaks this page's protocol version, and ${page}`, channel);
}

/**
 * Reloads the page, once in the tab's one mark (reload-mark.ts), as the core refuses a hello of its
 * own for its version, on the Watch Together socket or the live one (D675 §9), why saying which: at
 * once where nothing plays, and as its person leaves the film where one does, as a page out of date
 * does (reload-when-outdated.tsx). Whether it will: not on a page with no build of the core's own to
 * reload into (a discovery's page, whose reload brings the discovery's client again, or a development
 * page), nor in a page that reloaded from this build already, nor where the tab keeps nothing; there
 * the page says why it cannot connect (version-words.ts).
 */
export function reloadsForRefusedHello(
  why: string,
  client: NewerClient | undefined = pageNewerClient,
  watch: UpdateWatch = pageWatch,
): boolean {
  return watch.noteHelloRefused(client?.ownScript, why);
}

/** Forgets that the page reloaded for a refused hello, a hello of it welcomed (D675 §9). */
export function forgetRefusedHello(storage: StringStorage = tabStorage()): void {
  forgetReloadFor(storage, "refusedHello");
}

/**
 * Reloads the page, once in the tab's one mark, as the core answers D586's message at its start that
 * the page is too old (askerTooOld): a page left open, or cached, across an update, which a reload
 * brings into the core's own client (D675 §9). Whether it did: not for a core too old, which no
 * reload of the page mends, nor where the mark holds this build or the page has none.
 */
export function reloadsForRefusedCompat(
  answer: CompatAnswered,
  ownScript: string | undefined,
  tab: { readonly storage: StringStorage; readonly reload: () => void } = {
    storage: tabStorage(),
    reload: () => {
      window.location.reload();
    },
  },
): boolean {
  const { storage, reload } = tab;
  if (answer.verdict !== "askerTooOld" || !mayReloadFrom(storage, ownScript, "refusedCompat")) {
    return false;
  }
  markReload(storage, {
    build: ownScript,
    reason: "refusedCompat",

    note: `the page reloaded, once: the core answered D586's message that the page is too old; the page ran ${ownScript}`,
  });
  reload();
  return true;
}

/** Forgets that the page reloaded for D586's answer, the page started (D675 §9). */
export function forgetRefusedCompat(storage: StringStorage = tabStorage()): void {
  forgetReloadFor(storage, "refusedCompat");
}

/**
 * Asks the core D586's message now, as this page, for the words that say which side is to be
 * updated (D675 §10); undefined where the page has no way to ask it.
 */
export async function askCompatOfPage(
  client: NewerClient | undefined = pageNewerClient,
): Promise<CompatResult | undefined> {
  return await client?.askCompat?.();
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
