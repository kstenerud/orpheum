// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { directFetch, noteForTheLog, waitMs } from "@orpheum/sdk";
import { StrictMode, type JSX } from "react";
import { createRoot } from "react-dom/client";

import { storageIfAllowed, tabStorage } from "./browser-storage.ts";
import type { ClientFilesMessage } from "./client-files.ts";
import { i18n } from "./i18n.ts";
import { guardFormsOk } from "./form-ok.ts";
import { sendFailuresToConnect } from "./failure-reports.ts";
import { loaderConfigOf, type LoaderConfig } from "./loader-config.ts";
import { boundCoreIdAt } from "./loader-one-origin.ts";
import { removeUnownedKeys } from "./browser-storage.ts";
import { clearCookies } from "./loader-sweep.ts";
import type * as AtClientOriginRole from "./loader-at-client-origin.tsx";
import type * as AtLoaderOriginRole from "./loader-at-loader-origin.tsx";
import { exportingFunction, importModuleAt, loadRole, type PartLoadParts } from "./part-load.ts";
import { secureAddressOf } from "./secure-address.ts";

/** The keys the loader owns at its own origin: the household list, and the remembered realm. */
const ownedAtLoaderOrigin = new Set(["orpheum.loader.households", "orpheum.discovery.realm"]);

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error("index.html has no #root element; the loader cannot mount");
}
const root = createRoot(rootElement);
const localStore = storageIfAllowed(() => window.localStorage);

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
const roleLoadParts: PartLoadParts = {
  tab: tabStorage(),
  reload: () => {
    window.location.reload();
  },
  wait: waitMs,
  importAt: importModuleAt,
  note: {
    show: () => {
      root.render(
        <StrictMode>
          <p>{i18n.t("common.loading")}</p>
        </StrictMode>,
      );
      return () => {
        root.render(null);
      };
    },
  },
};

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
function showInARootOfItsOwn(failure: JSX.Element): void {
  const shown = document.createElement("div");
  document.body.append(shown);
  createRoot(shown).render(<StrictMode>{failure}</StrictMode>);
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
async function loaderPage(): Promise<JSX.Element | undefined> {
  const config = loaderConfigOf(document);
  if (config === undefined) {
    return <p>{i18n.t("loader.notConfigured")}</p>;
  }
  if (isMovedToHttps(config)) {
    return undefined;
  }
  clearOtherCoresCookies();
  sendLoaderFailures(config);
  const { origin, hash } = window.location;
  const coreId = boundCoreIdAt({ origin, hash, storage: localStore }, config.clientOrigins);
  if (coreId === undefined) {
    removeUnownedKeys(localStore, (key) => ownedAtLoaderOrigin.has(key));
    unregisterTheWholeClientsWorker();
    const { startAtLoaderOrigin } = await loadRole(
      "loader's role at its own origin",
      {
        load: async () => await import("./loader-at-loader-origin.tsx"),
        isRole: exportingFunction<typeof AtLoaderOriginRole>("startAtLoaderOrigin"),
      },
      roleLoadParts,
    );
    return startAtLoaderOrigin({
      config,
      storage: localStore,
      location: window.location,
      referrer: document.referrer,
      now: () => Date.now(),
    });
  }
  const { AtClientOriginPage } = await loadRole(
    "loader's role at a client's origin",
    {
      load: async () => await import("./loader-at-client-origin.tsx"),
      isRole: exportingFunction<typeof AtClientOriginRole>("AtClientOriginPage"),
    },
    roleLoadParts,
  );
  return (
    <AtClientOriginPage
      at={{
        config,
        coreId,
        storage: localStore,
        location: window.location,
        history: window.history,
        loaderOrigin: config.loaderOrigin,
        unmount: () => {
          root.unmount();
        },
        tellWorker,
        showFailure: showInARootOfItsOwn,
      }}
    />
  );
}

// The loader's pages run no input layer: OK on its sign-in's "remember my realm" submitted the form
// on the owner's Fire TV (2026-10-30). The client it runs later keeps its own guard as well.
guardFormsOk({ target: window, focused: () => document.activeElement }, noteForTheLog);
void loaderPage().then((page) => {
  if (page !== undefined) {
    root.render(<StrictMode>{page}</StrictMode>);
  }
});
