// SPDX-License-Identifier: MPL-2.0

/**
 * What the discovery's loader hands the core's client it runs (D308): one object on the window,
 * since the loader and the client are built apart, the one shipped with the discovery and the other
 * with each core, and so may be of different releases. Its shape is a protocol, as D273 §6's is: a
 * change to it is additive and raises `minor`; one that is not raises `major`, and the loader keeps
 * answering the major before it for D273 §7's window. A client that needs a major the loader lacks
 * says so, rather than failing obscurely.
 */

import type { MediaCredentials } from "@orpheum/sdk/media-credentials";
import type { RouteSeen } from "@orpheum/sdk/rtc-pairs";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";

import type { Session } from "./session.ts";

/** The loader interface's major version: the client refuses a loader of another. */
export const loaderMajor = 1;

/** The loader interface's minor version: what this source adds within the major. */
export const loaderMinor = 11;

/**
 * The meta element the client's build writes into its page's head naming loaderMajor, which the
 * core reads (Go's webclient.LoaderMajor) to state the loader interface its client speaks when it
 * answers the compatibility question (D586 §6, §9): a loader of another is told so before it runs
 * the client.
 */
export const loaderMajorMetaName = "orpheum-loader-major";

/** The tag the client's build adds to its page's head, as Vite's transformIndexHtml takes one. */
export function loaderMajorMeta(): {
  readonly tag: "meta";
  readonly attrs: { readonly name: string; readonly content: string };
  readonly injectTo: "head";
} {
  return {
    tag: "meta",
    attrs: { name: loaderMajorMetaName, content: String(loaderMajor) },
    injectTo: "head",
  };
}

/** The kind of path a loader's requests and media go over: a core's name, or WebRTC. */
type LoaderPathKind = "direct" | "webrtc";

/** The route the page's media take, as a problem report names it (D761 §6). */
export type LoaderRoute = "http" | RouteSeen;

/** The core the loader reached: its id, the fingerprint it holds for it, and the realm, when any. */
interface LoadedCore {
  readonly coreId: string;
  readonly fingerprint: string;
  readonly realm?: string | undefined;
}

/**
 * The session as a loader hands it: the members every loader of this major has, and, optional, each
 * one added since. A loader builds it from its own release's session.ts, so a member the client's
 * Session has gained is absent under an older loader: v0.8.18's client called isKnownAdmin on
 * v0.8.17's loader, which had none, and drew a black page (the owner's production, 2026-11-29). It
 * is named member by member so that one added to Session is no part of it until it is added here,
 * optional and with its minor, and sessionUnderLoader says what the client does without it: until
 * then sessionUnderLoader does not compile.
 */
export type LoaderSession = Pick<
  Session,
  | "token"
  | "signIn"
  | "signOut"
  | "signOutBecause"
  | "lastEndReason"
  | "deviceId"
  | "deviceProof"
  | "locator"
  | "handedUser"
  | "knownAs"
  | "noteKnownAs"
  | "subscribe"
> & {
  /**
   * Since minor 8: an older loader has none, and its client draws an admin's controls once GET /me
   * has answered, as before there was one.
   */
  readonly isKnownAdmin?: Session["isKnownAdmin"];
};

/** The loader's session as the client's own, each member an older loader lacks answered here. */
export function sessionUnderLoader(loader: Pick<OrpheumLoader, "session">): Session {
  const kept = loader.session;
  return { ...kept, isKnownAdmin: kept.isKnownAdmin ?? ((): boolean => false) };
}

/** The loader, as the client it runs finds it on the window. */
export interface OrpheumLoader {
  readonly major: number;
  readonly minor: number;
  readonly core: LoadedCore;
  /** Sends the client's API requests to the core, over whichever path reaches it now. */
  readonly fetch: FetchRequest;
  /** Opens the Watch Together socket over the path in use. */
  readonly openTogetherSocket: OpenTogetherSocket;
  /**
   * Tells listener each time the requests move from one path to another, with the name of the one
   * they went to (an older loader names none); returns its removal.
   */
  readonly onPathMove: (listener: (to?: string) => void) => () => void;
  /**
   * Tells listener whether the browser waits on the person to allow the local network, so the client
   * can say why it asks (webrtc-transport.md W2c item 8); returns its removal. Since minor 1: an
   * older loader has none, and its client says nothing.
   */
  readonly onLocalNetworkAsking?: (listener: (isAsking: boolean) => void) => () => void;
  /**
   * The kind of path the requests, and the media the service worker carries, go over now: on
   * WebRTC no media load reaches the browser's HTTP cache, so a film page's preload would be loaded
   * again by its Play page (the efficiency audit's finding 1). Since minor 2: an older loader has
   * none, and its client takes its path for HTTP.
   */
  readonly pathInUse?: () => LoaderPathKind;
  /**
   * The core's name the requests go to now, its origin, when they go to one directly: undefined over
   * WebRTC. It is the address a device the page hands a playlist to, which fetches it itself and
   * runs none of the page's code, reaches the core at; the client origin serves it no media (the
   * AirPlay lab, the owner's staging test, 2026-11-13). Since minor 6: an older loader has none, and
   * its client knows no such address.
   */
  readonly directOriginInUse?: () => string | undefined;
  /**
   * What carries the load of a media url now, for a stuck chunk's log: "http", the path's name, or
   * the WebRTC connection and its state (the SDK's mediaCarrierOf in the loader's own copy, which
   * carries the media). Since minor 3: an older loader has none, and its client's player says
   * "http" of every load.
   */
  readonly mediaCarrierOf?: (url: string) => string;
  /**
   * The route the page's media take now, for a problem report (D761 §6): "http" to the core's name,
   * or over WebRTC the selected pair's (the SDK's routeOf); undefined where the connection cannot
   * say. Since minor 10: an older loader has none, and its client's reports say no route.
   */
  readonly routeInUse?: () => Promise<LoaderRoute | undefined>;
  /**
   * Tells listener each time the way to the core may work again: the browser back online, or the
   * WebRTC transport in use connected again after a time with none; returns its removal. The client's
   * session connection then connects again at once, rather than after its own wait. Since minor 4: an
   * older loader has none, and its client hears the browser back online alone.
   */
  readonly onPathBack?: (listener: () => void) => () => void;
  /**
   * Whether the loader takes the page to the discovery's sign-in once its session ends
   * (client-origin-run.ts's leavesWhenSignedOut), so the client draws no sign-in of the
   * core's own meanwhile. Since minor 5: an older loader has none, and leaves for a core reached
   * through a realm alone.
   */
  readonly willLeaveWhenSignedOut?: boolean;
  /**
   * The session at this client origin, which the loader keeps, so the two never disagree about
   * where it is stored: the client signs in and out through it alone.
   */
  readonly session: LoaderSession;
  /**
   * Names what the media loads the loader carries for the client are signed in with: the session's
   * token by default, and a Watch Together viewer's membership beside it once the client says.
   */
  readonly setMediaCredentials: (credentials: () => MediaCredentials) => void;
  /**
   * Takes from the client whether its page needs its WebRTC connection while hidden as when shown, a
   * film playing in it or a cast's remote shown (hidden-need.ts): otherwise the loader's transport
   * paces its tries while the page is hidden (D482). Until the client says, a film playing alone
   * is the need. Since minor 7: an older loader has none, and paces nothing.
   */
  readonly setNeededHidden?: (isNeeded: () => boolean) => void;
  /** Goes to the discovery's list of households, this one among them (D308 §8). */
  readonly switchHousehold: () => void;
  /**
   * The first read the core's start answered with (D723 §1, §2), as the core's text, unread: the
   * client starts from it and makes no first read of its own (first-read.ts). Undefined where the
   * core answered none. Since minor 9: an older loader has none, and the client reads as before.
   */
  readonly firstRead?: string | undefined;
  /**
   * Where a page with nowhere else to go sends its person, Decline and a guest by link's ended
   * session among them, as the core's start named it (D807 §2). Undefined where it named none.
   * Since minor 11: an older loader has none, and the page says it can be closed (§4).
   */
  readonly deadEndSite?: string | undefined;
}

/** The window property the loader sets before it runs the client. */
export const loaderProperty = "orpheumLoader";

/** Whether found has the loader's shape: its versions, its core, and what it does. */
function isLoader(found: unknown): found is OrpheumLoader {
  if (typeof found !== "object" || found === null) {
    return false;
  }
  const field = (name: string): unknown => Reflect.get(found, name);
  return (
    typeof field("major") === "number" &&
    typeof field("minor") === "number" &&
    typeof field("core") === "object" &&
    typeof field("session") === "object" &&
    ["fetch", "openTogetherSocket", "onPathMove", "setMediaCredentials", "switchHousehold"].every(
      (name) => typeof field(name) === "function",
    )
  );
}

/** The loader on window, when a loader runs this page; undefined on the core's own origin. */
export function loaderOf(window: object): OrpheumLoader | undefined {
  const found: unknown = Reflect.get(window, loaderProperty);
  return isLoader(found) ? found : undefined;
}

/**
 * What runs this page, as the client finds it on window: no loader, the core's own origin; a loader
 * it recognises; or something set where the loader is that it does not, a loader of a release whose
 * shape it does not know, which is refused in words (D586 §9) rather than taken for no loader and
 * started as on the core's own origin, where none of its requests reach the core.
 */
export type LoaderFound =
  | { readonly kind: "none" }
  | { readonly kind: "loader"; readonly loader: OrpheumLoader }
  | { readonly kind: "unrecognised" };

/** What runs the page on window: see LoaderFound. */
export function loaderFoundOn(window: object): LoaderFound {
  const found: unknown = Reflect.get(window, loaderProperty);
  if (found === undefined || found === null) {
    return { kind: "none" };
  }
  return isLoader(found) ? { kind: "loader", loader: found } : { kind: "unrecognised" };
}

/** The loader's major a client needs and the one it found, when they differ. */
export interface LoaderRefusal {
  readonly needs: number;
  readonly has: number;
}

/** Why a client cannot run under the loader it found, or undefined when it can. */
export function loaderRefusal(loader: Pick<OrpheumLoader, "major">): LoaderRefusal | undefined {
  return loader.major === loaderMajor ? undefined : { needs: loaderMajor, has: loader.major };
}
