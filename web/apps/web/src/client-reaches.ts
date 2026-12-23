// SPDX-License-Identifier: MPL-2.0

/**
 * How the app reaches its core: on its own origin, the browser's way; under a discovery's loader
 * (D308), the loader's, whose every part the app takes from it here.
 */

import { readMediaCarrierFrom } from "@orpheum/sdk/media-carrier";
import { sendOwnMediaLoadsBy, type MediaCredentials } from "@orpheum/sdk/media-credentials";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";

import { builtScriptOf } from "./app-update.ts";
import { castReceiverAppIdOf, discoveryClientApiOf } from "./discovery-page.ts";
import { loaderConfigOf } from "./loader-config.ts";
import type { OrpheumLoader } from "./loader-interface.ts";
import { pathMovesHeardFrom, type PathMoves, type ThroughDiscovery } from "./services.ts";

/** How the app reaches its core: what its requests are sent by, and the session socket's opener. */
export interface Reaches {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly openTogetherSocket: OpenTogetherSocket;
  readonly pathMoves: PathMoves;
  /** The page's own client script, which the core's answers are compared with for an update. */
  readonly ownScript: string | undefined;
  readonly realm?: string | undefined;
  /** The page's core as its discovery finds it (Services.throughDiscovery). */
  readonly throughDiscovery?: ThroughDiscovery | undefined;
  /** The loader's Cast receiver application (Services.castReceiverAppId). */
  readonly castReceiverAppId?: string | undefined;
  /** Whether the loader takes a page signed out to the discovery's sign-in (Services'). */
  readonly willLeaveWhenSignedOut?: boolean | undefined;
  readonly switchHousehold?: (() => void) | undefined;
  readonly codeAddress?: string | undefined;
  readonly onLocalNetworkAsking?:
    ((listener: (isAsking: boolean) => void) => () => void) | undefined;
  /** Tells listener each time the way to the core may work again (Services.onPathBack). */
  readonly onPathBack: (listener: () => void) => () => void;
  /** The first read the loader hands, the core's text, unread (OrpheumLoader.firstRead). */
  readonly firstRead?: string | undefined;
  /** Where the page's dead ends go, as the loader hands it (OrpheumLoader.deadEndSite). */
  readonly deadEndSite?: string | undefined;
}

/** Tells listener each time the browser comes back online; returns its removal. */
function onBrowserOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  return () => {
    window.removeEventListener("online", listener);
  };
}

/** What tells that the way to the core may work again: RtcTransport.onBack's shape. */
interface TellsBack {
  readonly onBack: (listener: () => void) => () => void;
}

/** The word that the way to the core may work again on the core's own origin, and what moves it. */
export interface OwnOriginPathBack {
  /** Tells listener each time the way to the core may work again (Services.onPathBack). */
  readonly listen: (listener: () => void) => () => void;
  /** Hears the WebRTC transport the requests moved onto from now on, in place of the browser. */
  readonly moveTo: (transport: TellsBack) => void;
}

/**
 * When the way to the core may work again on the core's own origin: the browser back online, until
 * the requests move onto a WebRTC transport (transport-choice.ts), then the transport's word, which
 * hears the browser back online itself and tells a connection up after a time with none as well.
 * Told by the browser alone, a page whose connections went on a link that kept dropping, the phone
 * never offline, heard nothing when one was back (the owner's Android phone, staging, 2026-11-15).
 */
export function ownOriginPathBack(): OwnOriginPathBack {
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  let stopHearing = onBrowserOnline(tell);
  return {
    listen: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    moveTo: (transport) => {
      stopHearing();
      stopHearing = transport.onBack(tell);
    },
  };
}

/**
 * Where a TV asks for a code under a discovery's loader: the loader's host, from the page the loader
 * served this client in, so a remote types it (the owner, 2026-10-20: the client origin's 26
 * characters are not); undefined when the page names none.
 */
function codeAddressOf(page: Document): string | undefined {
  const origin = loaderConfigOf(page)?.loaderOrigin;
  return origin === undefined ? undefined : new URL(origin).host;
}

/** The core as the discovery at clientApi finds it, or undefined where the page names no discovery. */
function throughDiscoveryOf(
  core: OrpheumLoader["core"],
  clientApi: string,
): ThroughDiscovery | undefined {
  return clientApi === ""
    ? undefined
    : { clientApi, coreId: core.coreId, fingerprint: core.fingerprint };
}

/**
 * Has the player name what carries each media load by loader's word, which carries the media in its
 * own copy of the SDK: the client's copy carries none, so said "http" of every chunk given up over
 * WebRTC (the Fire TV through the discovery on staging, 2026-10-29). An older loader, which tells
 * nothing, leaves the client's own.
 */
export function takeMediaCarriers(loader: Pick<OrpheumLoader, "mediaCarrierOf">): void {
  if (loader.mediaCarrierOf !== undefined) {
    readMediaCarrierFrom(loader.mediaCarrierOf);
  }
}

/**
 * Names what the media under loader are signed with, credentials at the time of each load: those the
 * loader carries for the service worker, and those the page's own code asks for, which go the
 * loader's way past the worker (the SDK's sendOwnMediaLoadsBy, D627): the loader's copy of the SDK
 * carries the media, and this one would otherwise know no way of its own.
 */
export function signMediaUnder(
  loader: Pick<OrpheumLoader, "fetch" | "setMediaCredentials">,
  credentials: () => MediaCredentials,
): void {
  loader.setMediaCredentials(credentials);
  sendOwnMediaLoadsBy(loader.fetch, credentials);
}

/**
 * How the app reaches its core under loader, in page: its requests, socket and path moves the
 * loader's, whether the browser asks for the local network, which the loader tells (W2c item 8), and
 * when the way to the core may work again.
 */
export function reachesUnderLoader(loader: OrpheumLoader, page: Document): Reaches {
  return {
    fetch: loader.fetch,
    openTogetherSocket: loader.openTogetherSocket,
    pathMoves: pathMovesHeardFrom(loader),
    ownScript: builtScriptOf(page),
    realm: loader.core.realm,
    throughDiscovery: throughDiscoveryOf(loader.core, discoveryClientApiOf(page)),
    castReceiverAppId: castReceiverAppIdOf(page),
    // An older loader says nothing, and leaves for a core reached through a realm alone.
    willLeaveWhenSignedOut: loader.willLeaveWhenSignedOut ?? loader.core.realm !== undefined,
    switchHousehold: loader.switchHousehold,
    codeAddress: codeAddressOf(page),
    onLocalNetworkAsking: loader.onLocalNetworkAsking,
    // An older loader tells nothing of its path: the browser back online is all the client hears.
    onPathBack: loader.onPathBack ?? onBrowserOnline,
    // An older loader hands none: the client reads as before.
    firstRead: loader.firstRead,
    // An older loader hands none: the page's dead ends say it can be closed (D807 §4).
    deadEndSite: loader.deadEndSite,
  };
}
