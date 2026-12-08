// SPDX-License-Identifier: MPL-2.0

/**
 * What a discovery's loader is told by the page the discovery serves it in (D308): the discovery's
 * client API, whether it has realms, the pattern of its client origins, and where its households'
 * admin accounts are, each in a meta element, since the loader reads no environment (D204).
 */

import type { StringStorage } from "./browser-storage.ts";
import { discoveryClientApiOf, discoveryHasRealms } from "./discovery-page.ts";

/**
 * The meta element a discovery names its client origins by: "https://{core}.client.example", or one
 * origin, "https://discovery.example", at a household's own discovery, which has one core (D603).
 */
const clientOriginsMetaName = "orpheum-client-origins";

/** The meta element a discovery names the loader's own origin by: "https://discovery.example". */
const loaderOriginMetaName = "orpheum-loader-origin";

/**
 * The meta element a discovery with accounts names where its households' admins keep them by:
 * "https://account.discovery.example". The sign-in links there (the owner, 2026-11-20).
 */
const accountOriginMetaName = "orpheum-account-origin";

/** The part of the pattern a core's id takes. */
const corePlace = "{core}";

/** What a core's id is: lowercase letters and digits, one DNS label. */
const coreIdPattern = /^[a-z0-9]{1,63}$/u;

/** Whether coreId is a core's id, one a client origin can be built from. */
export function isCoreId(coreId: string): boolean {
  return coreIdPattern.test(coreId);
}

/** What the loader is told by its page. */
export interface LoaderConfig {
  readonly clientApi: string;
  readonly hasRealms: boolean;
  /**
   * Each core's client origin, its id in place of "{core}": "https://{core}.client.example"; or, at a
   * discovery of one household with no realms, the one origin its one core's client runs at.
   */
  readonly clientOrigins: string;
  /** The loader's own origin, where the household list is (D308 §8). */
  readonly loaderOrigin: string;
  /** Where the discovery's households keep their admin accounts; absent at one with none. */
  readonly accountOrigin?: string | undefined;
}

/** What page tells the loader, or undefined for a page that is no discovery's loader. */
export function loaderConfigOf(page: Pick<Document, "querySelector">): LoaderConfig | undefined {
  const clientApi = discoveryClientApiOf(page);
  const named = (name: string): string =>
    page.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? "";
  const clientOrigins = named(clientOriginsMetaName);
  const loaderOrigin = named(loaderOriginMetaName);
  const places = clientOrigins.split(corePlace).length - 1;
  const hasRealms = discoveryHasRealms(page);
  // One origin serves one household alone: a discovery with realms has many, and each core's client
  // runs at an origin of its own there, so no core's code reads another's session (D308 §7).
  const isPlaced = places === 1 || (places === 0 && !hasRealms);
  if (clientApi === "" || loaderOrigin === "" || clientOrigins === "" || !isPlaced) {
    return undefined;
  }
  const accountOrigin = named(accountOriginMetaName);
  return {
    clientApi,
    hasRealms,
    clientOrigins,
    loaderOrigin,
    accountOrigin: accountOrigin === "" ? undefined : accountOrigin,
  };
}

/** Whether clientOrigins is one origin, a household's own discovery's, not a pattern of many. */
export function isOneOrigin(clientOrigins: string): boolean {
  return !clientOrigins.includes(corePlace);
}

/** The core whose client origin origin is, or undefined at an origin that is none's: the loader's. */
export function coreIdOfOrigin(origin: string, clientOrigins: string): string | undefined {
  const [before = "", after = ""] = clientOrigins.split(corePlace);
  if (!origin.startsWith(before) || !origin.endsWith(after)) {
    return undefined;
  }
  const coreId = origin.slice(before.length, origin.length - after.length);
  return coreIdPattern.test(coreId) ? coreId : undefined;
}

/**
 * The client origin of coreId, built from the pattern alone and never from a URL the page was given,
 * so no link sends the browser anywhere else (the audit's open redirect); undefined for an id that is
 * not one. At one origin, that origin, whatever the id.
 */
export function clientOriginOf(coreId: string, clientOrigins: string): string | undefined {
  return coreIdPattern.test(coreId) ? clientOrigins.replace(corePlace, coreId) : undefined;
}

/** What the page at the loader's origin starts from. */
export interface AtLoaderOrigin {
  readonly config: LoaderConfig;
  readonly storage: StringStorage | undefined;
  readonly location: Pick<Location, "hash" | "pathname" | "search" | "replace" | "assign">;
  readonly referrer: string;
  readonly now: () => number;
}
