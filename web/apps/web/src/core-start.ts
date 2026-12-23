// SPDX-License-Identifier: MPL-2.0

/**
 * The loader's one request to start a page (D723 §1, §4): it asks the compatibility question, says
 * the address the page opened at where that names a screen whose data a start carries, and carries
 * the session's token; the core answers with the compatibility answer, the signed manifest, the
 * client's page and the first read. Here each is read only as far as its shape: the run checks the
 * answer, the manifest and the page by the same code as when each is asked alone
 * (loader-run-client.ts), and the first read is never read by the loader at all (D723 §2). An
 * answer of no such shape, a 404 from a core before the start among them, is none, and the loader
 * asks as before.
 */

import { apiPrefix } from "@orpheum/sdk/client";
import { compatAnswerOf, compatQueryOf, type CompatAnswered } from "@orpheum/sdk/compat";
import { fromBase64 } from "@orpheum/sdk/discovery";
import type { components } from "@orpheum/sdk/gen/api";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { questionOf, type CompatAsker } from "./compat-asked.ts";
import { parseRoute, routeHref, type Route } from "./router.ts";

/** The core's signed manifest of its client, as GET /client-manifest answers it. */
export type ManifestBody = components["schemas"]["ClientManifestBody"];

/** What the core's start answered, each part as its own endpoint would. */
export interface StartAnswered {
  readonly compat: CompatAnswered;
  /** The signed manifest; undefined where the core has none to sign, as /client-manifest's 404. */
  readonly manifest: ManifestBody | undefined;
  /** The client's page, its bytes; undefined where the core serves no client. */
  readonly page: Uint8Array<ArrayBuffer> | undefined;
  /** The first read, the core's text, unread (D723 §2); undefined where the core answered none. */
  readonly firstRead: string | undefined;
  /**
   * Where a page with nowhere else to go sends its person, the suggestion's site (D807 §2);
   * undefined where the core names none.
   */
  readonly deadEndSite: string | undefined;
}

/**
 * The screens whose address a start is told: those whose data it carries (D723 §3), and the core's
 * twin, internal/core/api/testdata/start-screens.json, names no others. No other address is ever
 * sent, for one such as an invitation's carries its secret in its query.
 */
const startScreens: ReadonlySet<Route["screen"]> = new Set(["home", "title", "series-page"]);

/**
 * The address a start is told for a page opened at location: the client's own address of the route
 * it reads there, made from the route alone, so nothing of the query but a series' season goes; or
 * undefined, and no address is sent, for any other screen.
 */
export function startAddressOf(
  location: Pick<Location, "pathname" | "search">,
): string | undefined {
  const route = parseRoute(location.pathname, location.search);
  return startScreens.has(route.screen) ? routeHref(route) : undefined;
}

/** Whether value is a JSON object, not an array or null. */
function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Marks a part present but not of its shape, which makes the whole answer none. */
const misshapen = Symbol("misshapen");

/** text when it is a string, undefined when absent, misshapen otherwise. */
function optionalText(text: unknown): string | undefined | typeof misshapen {
  if (text === undefined) {
    return undefined;
  }
  return typeof text === "string" ? text : misshapen;
}

/** The manifest the answer carries, undefined when absent, misshapen when not of its shape. */
function manifestOf(body: unknown): ManifestBody | undefined | typeof misshapen {
  if (body === undefined) {
    return undefined;
  }
  if (!isObject(body)) {
    return misshapen;
  }
  const manifest: unknown = Reflect.get(body, "manifest");
  const signature: unknown = Reflect.get(body, "signature");
  const publicKey: unknown = Reflect.get(body, "publicKey");
  return typeof manifest === "string" &&
    typeof signature === "string" &&
    typeof publicKey === "string"
    ? { manifest, signature, publicKey }
    : misshapen;
}

/** The page's bytes from its unpadded base64url, misshapen when it is not that. */
function pageOf(text: string | undefined): Uint8Array<ArrayBuffer> | undefined | typeof misshapen {
  try {
    return text === undefined ? undefined : fromBase64(text);
  } catch {
    return misshapen;
  }
}

/** The start's answer read as far as its shape, or undefined when body is not of it. */
function startAnsweredOf(body: unknown): StartAnswered | undefined {
  if (!isObject(body)) {
    return undefined;
  }
  // The answer in the version asked, under the key of its version (D785 §2): compatibilityAnswer
  // from version 2; compat from a core before it, which answers version 1 whatever is asked.
  const newer: unknown = Reflect.get(body, "compatibilityAnswer");
  const compatBody: unknown = newer === undefined ? Reflect.get(body, "compat") : newer;
  const compat = isObject(compatBody) ? compatAnswerOf(compatBody) : undefined;
  const manifest = manifestOf(Reflect.get(body, "clientManifest"));
  const pageText = optionalText(Reflect.get(body, "clientPage"));
  const page = pageText === misshapen ? misshapen : pageOf(pageText);
  const firstRead = optionalText(Reflect.get(body, "firstRead"));
  const deadEndSite = optionalText(Reflect.get(body, "deadEndSite"));
  if (
    compat === undefined ||
    manifest === misshapen ||
    page === misshapen ||
    firstRead === misshapen ||
    deadEndSite === misshapen
  ) {
    return undefined;
  }
  return { compat, manifest, page, firstRead, deadEndSite };
}

/**
 * Asks the core over send to start the page, once (D723 §1): as asker, with the session's token
 * where the origin holds one, and with address, from startAddressOf, where there is one. Undefined,
 * for the loader to ask as before (§4), where the core answers anything but a start of its shape, a
 * core before it answering 404, or the request fails. Never throws.
 */
export async function askCoreStart(
  send: FetchRequest,
  start: {
    readonly asker: CompatAsker;
    readonly token: string | undefined;
    readonly address: string | undefined;
  },
): Promise<StartAnswered | undefined> {
  const query = new URLSearchParams(compatQueryOf(questionOf(start.asker)));
  if (start.address !== undefined) {
    query.set("address", start.address);
  }
  const headers = new Headers();
  if (start.token !== undefined) {
    headers.set("Authorization", `Bearer ${start.token}`);
  }
  try {
    const answer = await send(
      new Request(`${apiPrefix}/start?${query.toString()}`, { headers, cache: "no-store" }),
    );
    return answer.ok ? startAnsweredOf(await answer.json()) : undefined;
  } catch {
    return undefined;
  }
}
