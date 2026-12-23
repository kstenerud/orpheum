// SPDX-License-Identifier: MPL-2.0

import { directFetch } from "@orpheum/sdk/direct-path";
import { noteForTheLog } from "@orpheum/sdk/problem";
import { waitMs } from "@orpheum/sdk/wait-ms";
import type { JSX } from "react";
import { createRoot, type Root } from "react-dom/client";

import { removeUnownedKeys, storageIfAllowed, tabStorage } from "./browser-storage.ts";
import type { ClientFilesMessage } from "./client-files.ts";
import type { AtClientOrigin } from "./client-origin-run.ts";
import { guardFormsOk } from "./form-ok.ts";
import { sendFailuresToConnect } from "./failure-reports.ts";
import { loaderConfigOf, type AtLoaderOrigin, type LoaderConfig } from "./loader-config.ts";
import { boundCoreIdAt, locatedByLinkAt } from "./loader-one-origin.ts";
import { applyMagnificationHere, postersARowKey } from "./magnification.ts";
import {
  applyDisplayCalibrationHere,
  fullScreenHeightKey,
  marginsKey,
} from "./display-calibration.ts";
import { moveRenamedKeysAtLoaderOrigin } from "./renamed-keys.ts";
import { clearCookies } from "./loader-sweep.ts";
import { importModuleAt, type PartLoadParts } from "./part-load.ts";
import { secureAddressOf } from "./secure-address.ts";

// The loader's start (loader-main.tsx draws its elements): what it reads of the page, the window
// and the service worker, and the roles it loads.

/** What the loader's page draws, handed in by its entry (loader-main.tsx). */
export interface LoaderViews {
  /** A screen's Loading…, while a role's code comes. */
  readonly loading: () => JSX.Element;
  /** The page where the discovery serving it set no loader configuration. */
  readonly notConfigured: () => JSX.Element;
  /** page in React's strict mode, as each root draws it. */
  readonly strict: (page: JSX.Element) => JSX.Element;
  /** The loader's role at its own origin, its code loaded with parts. */
  readonly atLoaderOrigin: (
    at: AtLoaderOrigin,
    parts: PartLoadParts,
  ) => Promise<JSX.Element | undefined>;
  /** The loader's role at a client's origin, its code loaded with parts. */
  readonly atClientOrigin: (at: AtClientOrigin, parts: PartLoadParts) => Promise<JSX.Element>;
}

/** What the loader's page made as it started, which its page is drawn with. */
interface LoaderPage {
  readonly root: Root;
  readonly localStore: Storage | undefined;
  readonly views: LoaderViews;
  readonly roleLoadParts: PartLoadParts;
}

/**
 * The keys the loader owns at its own origin: the household list, the remembered realm, and the
 * device's magnification and display calibration it draws at (magnification.ts,
 * display-calibration.ts).
 */
const ownedAtLoaderOrigin = new Set([
  "orpheum.loader.households",
  "orpheum.discovery.realm",
  postersARowKey,
  marginsKey,
  fullScreenHeightKey,
]);

/** Tells the service worker controlling the page the client's files, once it has kept them. */
async function tellWorker(message: ClientFilesMessage): Promise<void> {
  const controller = navigator.serviceWorker.controller;
  if (controller === null) {
    throw new Error(
      "no service worker controls the page, so the server's client cannot be checked",
    );
  }
  const { port1, port2 } = new MessageChannel();
  const kept = new Promise<void>((resolve) => {
    port1.onmessage = () => {
      resolve();
    };
  });
  controller.postMessage(message, [port2]);
  await kept;
}

/**
 * What the loader's role is loaded with: as main.tsx loads the loader (part-load.ts), and the note
 * the page shows while it waits for it, a screen's Loading… (screen-load.tsx ScreenLoading), drawn
 * by the loader's own bundle in its root, which the role's page then takes.
 */
function roleLoadPartsOver(root: Root, loading: () => JSX.Element): PartLoadParts {
  return {
    tab: tabStorage(),
    reload: () => {
      window.location.reload();
    },
    wait: waitMs,
    importAt: importModuleAt,
    note: {
      show: () => {
        root.render(loading());
        return () => {
          root.render(null);
        };
      },
    },
  };
}

/** Clears this origin's cookies: no page the loader serves sets one, so any here was set by another core's page (D308 §7). */
function clearOtherCoresCookies(): void {
  clearCookies(
    {
      read: () => document.cookie,
      write: (cookie) => {
        document.cookie = cookie;
      },
    },
    window.location.hostname,
  );
}

/** Unregisters the whole client's own worker, from before the loader, no longer this origin's. */
function unregisterTheWholeClientsWorker(): void {
  void navigator.serviceWorker
    .getRegistrations()
    .then(async (registrations) => {
      await Promise.all(registrations.map(async (registration) => await registration.unregister()));
    })
    .catch(() => undefined);
}

/**
 * Sends the loader's failures to Connect, as a stranger's (D591 §1): the loader has no core session.
 * A client it runs sends its own to its core in their place (client-main.tsx).
 */
function sendLoaderFailures(config: LoaderConfig): void {
  sendFailuresToConnect(
    config.clientApi,
    { path: () => window.location.pathname, uncaughtFrom: window },
    directFetch(new URL(config.clientApi, window.location.href).origin),
  );
}

/** Shows a failure once the loader's root is down: it gets a root of its own. */
function showInARootOfItsOwn(failure: JSX.Element, strict: LoaderViews["strict"]): void {
  const shown = document.createElement("div");
  document.body.append(shown);
  createRoot(shown).render(strict(failure));
}

/** Sends a page opened over plain http to its https address, where the loader can run; whether it did. */
function isMovedToHttps(config: LoaderConfig): boolean {
  const secureAddress = secureAddressOf(
    { href: window.location.href, isSecure: window.isSecureContext },
    [config.loaderOrigin, config.clientOrigins],
  );
  if (secureAddress === undefined) {
    return false;
  }
  window.location.replace(secureAddress);
  return true;
}

/**
 * The loader's page, at whichever origin it is served. Each origin's role is loaded as it is
 * needed, so a page parses only the one it runs (web architecture audit, 2026-11-10: a television
 * at a client's origin parsed the loader origin's too); the service worker keeps a role's file as it
 * keeps the loader's (sw.ts keptLoaderFile, D308 §7).
 */
async function loaderPage(page: LoaderPage): Promise<JSX.Element | undefined> {
  const { root, localStore, views, roleLoadParts } = page;
  const config = loaderConfigOf(document);
  if (config === undefined) {
    return views.notConfigured();
  }
  if (isMovedToHttps(config)) {
    return undefined;
  }
  clearOtherCoresCookies();
  sendLoaderFailures(config);
  const { origin } = window.location;
  const locatedByLink = await locatedByLinkAt(window.location, {
    clientOrigins: config.clientOrigins,
    client: { clientApi: config.clientApi },
  });
  const coreId = boundCoreIdAt(
    { origin, linked: locatedByLink?.coreId, storage: localStore },
    config.clientOrigins,
  );
  if (coreId === undefined) {
    removeUnownedKeys(localStore, (key) => ownedAtLoaderOrigin.has(key));
    unregisterTheWholeClientsWorker();
    return await views.atLoaderOrigin(
      {
        config,
        storage: localStore,
        location: window.location,
        referrer: document.referrer,
        now: () => Date.now(),
      },
      roleLoadParts,
    );
  }
  return await views.atClientOrigin(
    {
      config,
      coreId,
      locatedByLink: locatedByLink?.coreId === coreId ? locatedByLink : undefined,
      storage: localStore,
      location: window.location,
      history: window.history,
      loaderOrigin: config.loaderOrigin,
      unmount: () => {
        root.unmount();
      },
      tellWorker,
      showFailure: (failure) => {
        showInARootOfItsOwn(failure, views.strict);
      },
    },
    roleLoadParts,
  );
}

/**
 * Starts the loader's page in index.html's #root, drawing views: the start of the loader's entry
 * (loader-main.tsx).
 */
export function startTheLoader(views: LoaderViews): void {
  const rootElement = document.getElementById("root");
  if (rootElement === null) {
    throw new Error("index.html has no #root element; the loader cannot mount");
  }
  const localStore = storageIfAllowed(() => window.localStorage);
  // A key D783 renamed is read under its new name at the loader's origin, the magnification's first;
  // at a client's, the client's own start moves them (renamed-keys.ts).
  moveRenamedKeysAtLoaderOrigin(
    { origin: window.location.origin, loaderOrigin: loaderConfigOf(document)?.loaderOrigin },
    localStore,
  );
  // The loader's pages, the sign-in's among them, are drawn at this device's magnification
  // (magnification.ts, the owner, 2026-12-12), as the client's are.
  applyMagnificationHere();
  applyDisplayCalibrationHere();
  const root = createRoot(rootElement);
  const roleLoadParts = roleLoadPartsOver(root, views.loading);
  // The loader's pages run no input layer: OK on its sign-in's "remember my realm" submitted the form
  // on the owner's Fire TV (2026-10-30). The client it runs later keeps its own guard as well.
  guardFormsOk({ target: window, focused: () => document.activeElement }, noteForTheLog);
  void loaderPage({ root, localStore, views, roleLoadParts }).then((page) => {
    if (page !== undefined) {
      root.render(views.strict(page));
    }
  });
}
