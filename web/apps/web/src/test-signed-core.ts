// SPDX-License-Identifier: MPL-2.0

import { clientManifestMessage } from "@orpheum/sdk/client-manifest";
import { base64url } from "@orpheum/sdk/discovery";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { sha256Of } from "./client-files.ts";

/**
 * A core's client page for the loader's tests: its own style and script under its assets, and a
 * script from elsewhere and an inline one, which the loader runs neither of.
 */
export const clientPage: string =
  "<!doctype html><html><head>" +
  '<link rel="stylesheet" href="/assets/index-a.css">' +
  '<script type="module" crossorigin src="/assets/index-b.js"></script>' +
  '<script src="https://elsewhere.example/x.js"></script>' +
  "<script>alert(1)</script>" +
  '</head><body><div id="root"></div></body></html>';

/**
 * A core with its own key, which signs the manifest of a client whose page is clientPage and serves
 * page at "/": a page other than clientPage is one changed since it was signed.
 */
export async function coreServing(page: string): Promise<{
  readonly send: FetchRequest;
  readonly fingerprint: string;
  /** The signed manifest, as GET /client-manifest answers it. */
  readonly manifestBody: {
    readonly manifest: string;
    readonly signature: string;
    readonly publicKey: string;
  };
  /** The page it serves at "/". */
  readonly page: string;
}> {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const pageBytes = new TextEncoder().encode(clientPage);
  const manifest = new TextEncoder().encode(
    JSON.stringify({
      version: "v0.2.0-nas.9",
      script: "index-b.js",
      files: [
        { path: "index.html", size: pageBytes.length, sha256: await sha256Of(pageBytes.buffer) },
      ],
    }),
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("Ed25519", keys.privateKey, clientManifestMessage(manifest)),
  );
  const manifestBody = {
    manifest: base64url(manifest),
    signature: base64url(signature),
    publicKey: base64url(publicKey),
  };
  const send: FetchRequest = (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/client-manifest") {
      return Promise.resolve(Response.json(manifestBody));
    }
    return Promise.resolve(path === "/" ? new Response(page) : new Response("", { status: 404 }));
  };
  const fingerprint = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", publicKey)));
  return { send, fingerprint, manifestBody, page };
}

/** The path of the core's one start (D723 §1). */
export const startPath = "/api/v1/start";

/**
 * A core of D723 that answers its start, as served answers each part, with the compatibility answer
 * compat and the first read firstRead, else as served does; each request it is sent is kept in
 * asked.
 */
export function coreStarting(
  served: Awaited<ReturnType<typeof coreServing>>,
  start: {
    readonly compat: Record<string, unknown>;
    readonly firstRead?: string;
    readonly deadEndSite?: string;
    readonly asked: Request[];
  },
): FetchRequest {
  return async (request) => {
    start.asked.push(request);
    if (new URL(request.url).pathname !== startPath) {
      return await served.send(request);
    }
    // Under the key of the answer's version, as a core answers (D785 §2): compatibilityAnswer from
    // version 2, compat before it.
    const isNewer = typeof start.compat["answerVersion"] === "number";
    return Response.json({
      [isNewer ? "compatibilityAnswer" : "compat"]: start.compat,
      clientManifest: served.manifestBody,
      clientPage: base64url(new TextEncoder().encode(served.page)),
      ...(start.firstRead === undefined ? {} : { firstRead: start.firstRead }),
      ...(start.deadEndSite === undefined ? {} : { deadEndSite: start.deadEndSite }),
    });
  };
}
