// SPDX-License-Identifier: MPL-2.0

import type { operations } from "./gen/api.ts";
import type { FetchRequest } from "./switchable-fetch.ts";

/**
 * What a page's media loads are signed with: its own session's token, and a Watch Together viewer's
 * membership, which the core's viewer cookie carries on its own origin and no cookie reaches from
 * another (discovery-core.md K10).
 */
export interface MediaCredentials {
  readonly token: string | undefined;
  readonly viewer: string | undefined;
}

/** The headers a film's chunk is asked for with, as the API declares them. */
type ChunkHeaders = NonNullable<operations["getChunkFile"]["parameters"]["header"]>;

/**
 * The header a viewer's membership goes in (internal/core/api.ViewerHeaderName), checked against the
 * API's declaration, so a rename on the server fails the type check rather than the guest's film.
 */
export const viewerHeaderName: "Orpheum-Viewer" = "Orpheum-Viewer" satisfies keyof ChunkHeaders;

/** Signs headers, a media load's, with credentials, unless the load names its own. */
export function signMediaLoad(headers: Headers, credentials: MediaCredentials): void {
  if (credentials.token !== undefined && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${credentials.token}`);
  }
  if (credentials.viewer !== undefined && !headers.has(viewerHeaderName)) {
    headers.set(viewerHeaderName, credentials.viewer);
  }
}

/** What sends a media load the page asks for itself, where the page carries its media (sendOwnMediaLoadsBy). */
let ownMediaLoads: FetchRequest | undefined;

/**
 * Has the page's own media loads, those its code asks for and reads itself, go by send, its path to
 * the core, signed with credentials at the time, and so past the service worker. A load the worker
 * takes is asked of the page again, and sent only once the page's code runs: asked for just before
 * the Play page drew, a start's first chunks left a Fire TV some 400–500 ms later, as the drawing
 * ended (staging, 2026-12-06; D627). Told wherever the page carries its media (carryMediaOver), and
 * by a client under a loader of another build, whose own copy of this carries none.
 */
export function sendOwnMediaLoadsBy(send: FetchRequest, credentials: () => MediaCredentials): void {
  ownMediaLoads = (request) => {
    const headers = new Headers(request.headers);
    signMediaLoad(headers, credentials());
    return send(new Request(request, { headers }));
  };
}

/**
 * Sends request by the path the page names at the time it is sent: a playback outlives a move of its
 * page's path (the kept path's, D627), and each of its loads goes the way the page's media goes then.
 */
const sendingOwnMediaLoad: FetchRequest = (request) =>
  ownMediaLoads === undefined
    ? Promise.reject(new Error("the page names no path"))
    : ownMediaLoads(request);

/**
 * What sends a media load the page asks for and reads itself: its path to the core where it carries
 * its media, as the page names it at each load; undefined where it carries none and the browser's
 * own fetch reaches the core.
 */
export function ownMediaLoadsSender(): FetchRequest | undefined {
  return ownMediaLoads === undefined ? undefined : sendingOwnMediaLoad;
}
