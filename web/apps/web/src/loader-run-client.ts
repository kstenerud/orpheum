// SPDX-License-Identifier: MPL-2.0

/**
 * How the discovery's loader runs the core's own client once it reached the core (D308 §6): the
 * core's signed manifest of its client's files is checked by the key the link's answer proved, the
 * hand-off or this origin's memory named, or, reached directly by a link before any was, the key the
 * core proves by the link (D776 §10), the client's version against the discovery's floor and its page against its
 * hash; the files are handed to the service worker, which answers none whose hash is not the
 * manifest's; and the client's own scripts and styles are added to this page, with the loader's
 * interface on the window for it to take, with the first read the core's start answered, unread
 * (D723 §2).
 */

import { createApi } from "@orpheum/sdk/client";
import { verifyClientManifest } from "@orpheum/sdk/client-manifest";
import type { CompatAnswered, CompatResult } from "@orpheum/sdk/compat";
import {
  base64url,
  fromBase64,
  keyFingerprint,
  NotFound,
  type KeyFollowing,
} from "@orpheum/sdk/discovery";
import { Refusal } from "@orpheum/sdk/failure-verdict";
import { directProofOf, linkLocateHash, linkRoot, type Link } from "@orpheum/sdk/link";
import { noteStep } from "@orpheum/sdk/steps";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import {
  manifestOf,
  sha256Of,
  type ClientFilesMessage,
  type ClientManifest,
} from "./client-files.ts";
import {
  askCoreCompat,
  loaderName,
  loaderSpeaks,
  refusalHappened,
  refusingAnswer,
  type CompatAsker,
} from "./compat-asked.ts";
import {
  askCoreStart,
  startAddressOf,
  type ManifestBody,
  type StartAnswered,
} from "./core-start.ts";
import { loaderProperty, type OrpheumLoader } from "./loader-interface.ts";

/**
 * Why the loader does not run the core's client: an unsigned manifest, a changed page, a version the
 * discovery refuses, or the core's answer to the compatibility question naming a side too old
 * (incompatible, D586 §6), which it carries for its words to be shown.
 */
export class ClientRefused extends Refusal {
  readonly reason: "unsigned" | "refusedVersion" | "pageChanged" | "incompatible";
  /** The core's answer, where it refused for one. */
  readonly answer: CompatAnswered | undefined;

  constructor(reason: ClientRefused["reason"], message: string, answer?: CompatAnswered) {
    super(message);
    this.reason = reason;
    this.answer = answer;
  }
}

/** One of the client page's styles or scripts: its element's tag and attributes. */
export interface ClientPart {
  readonly tag: "link" | "script";
  readonly attributes: readonly (readonly [string, string])[];
}

/** What running the client takes: the path to the core, the discovery's floor, and the page. */
export interface RunParts {
  readonly send: FetchRequest;
  /** The fingerprint of the core's key this origin holds; "" while it holds none. */
  readonly fingerprint: string;
  /**
   * The link the core was reached by, and the core its origin is: with no fingerprint, the core is
   * asked to prove its key by the link before its manifest is (D776 §10). None takes the fingerprint
   * alone.
   */
  readonly byLink?: { readonly link: Link; readonly coreId: string } | undefined;
  /** How a manifest signed by the core's next key is followed to (D618 §4); none takes only the held. */
  readonly follow?: KeyFollowing | undefined;
  /**
   * The session's token where this origin holds one, which the core's start reads its first read by
   * (D723 §1); none sends none.
   */
  readonly token?: (() => string | undefined) | undefined;
  /**
   * Where the page opened: the start is told its address only where startAddressOf allows; none
   * tells none.
   */
  readonly location?: Pick<Location, "pathname" | "search"> | undefined;
  /** The client versions the discovery refuses, as it says; none when it says nothing. */
  readonly refusedVersions: () => Promise<readonly string[]>;
  /** A page to read the client's page in, inertly. */
  readonly inertPage: Document;
  /** Puts the loader on the window and adds the client's parts to the page, which runs them. */
  readonly mount: (loader: OrpheumLoader, parts: readonly ClientPart[]) => void;
  /** Tells the service worker the client's files, settling once it has kept them. */
  readonly tellWorker: (message: ClientFilesMessage) => Promise<void>;
}

/** How many bytes the nonce a direct proof is asked with has (D776 §10). */
const linkNonceBytes = 32;

/**
 * The fingerprint the core's manifest is checked by: the one held; else, reached by a link before
 * any key was pinned, as over the core's own HTTPS name, the LAN or a native app's mDNS (D776 §10),
 * the key the core proves it holds the link's secret by: its MAC over a fresh nonce, the link's
 * origin, the core's id and the key, which must be the origin's core (§9, §12). A link the core holds
 * no more, or proves another's, is NotFound (D778 §3); an answer that is no proof is ClientRefused.
 */
async function provenFingerprint(parts: RunParts): Promise<string> {
  const { byLink } = parts;
  if (parts.fingerprint !== "" || byLink === undefined) {
    return parts.fingerprint;
  }
  const root = await linkRoot(byLink.link);
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(linkNonceBytes));
  const api = createApi({ getToken: () => undefined, fetch: parts.send });
  const { data, response } = await api.POST("/link-proof", {
    body: { hash: await linkLocateHash(root), nonce: base64url(nonce) },
  });
  if (response.status === 404) {
    throw new NotFound();
  }
  if (data === undefined) {
    throw new ClientRefused(
      "unsigned",
      `the server answered ${String(response.status)} for its proof by the link`,
    );
  }
  const publicKey = fromBase64(data.publicKey);
  const isProven =
    data.coreId === byLink.coreId &&
    data.proof === (await directProofOf(root, { coreId: data.coreId, nonce, publicKey }));
  if (!isProven) {
    // A proof not the link's is a link this server cannot use, told as one it holds no more (the
    // owner, 2026-12-21).
    throw new NotFound();
  }
  noteStep("the server proved its key by the link");
  return await keyFingerprint(publicKey);
}

/** The core's signed manifest, asked for alone and checked by verifiedManifest. */
async function checkedManifest(
  send: FetchRequest,
  fingerprint: string,
  follow?: KeyFollowing,
): Promise<ClientManifest> {
  const api = createApi({ getToken: () => undefined, fetch: send });
  const { data, response } = await api.GET("/client-manifest");
  if (data === undefined) {
    throw new ClientRefused(
      "unsigned",
      `the server answered ${String(response.status)} for its client's manifest`,
    );
  }
  return await verifiedManifest(data, fingerprint, follow);
}

/** The manifest answered, checked by the key whose fingerprint is held, or followed to. */
async function verifiedManifest(
  data: ManifestBody,
  fingerprint: string,
  follow: KeyFollowing | undefined,
): Promise<ClientManifest> {
  const manifest = fromBase64(data.manifest);
  const isSigned = await verifyClientManifest({
    publicKey: fromBase64(data.publicKey),
    fingerprint,
    follow,
    manifest,
    signature: fromBase64(data.signature),
  });
  const parsed = isSigned ? manifestOf(new TextDecoder().decode(manifest)) : undefined;
  if (parsed === undefined) {
    throw new ClientRefused(
      "unsigned",
      "the server's client manifest is not signed by its own key",
    );
  }
  return parsed;
}

/** The client's page, fetched over the path and checked by verifiedPage. */
async function checkedPage(send: FetchRequest, manifest: ClientManifest): Promise<string> {
  // The core answers its page at "/": Go's file server sends a request for /index.html there.
  const answer = await send(new Request("/"));
  const bytes = await answer.arrayBuffer();
  return await verifiedPage(answer.ok ? bytes : undefined, manifest);
}

/** The client's page, its bytes, checked by the hash its manifest names; undefined is none served. */
async function verifiedPage(
  bytes: ArrayBuffer | undefined,
  manifest: ClientManifest,
): Promise<string> {
  const named = manifest.files.find((file) => file.path === "index.html");
  if (named === undefined || bytes === undefined || (await sha256Of(bytes)) !== named.sha256) {
    throw new ClientRefused("pageChanged", "the server's client page is not the one it signed");
  }
  return new TextDecoder().decode(bytes);
}

/**
 * The client page's styles and scripts: only those its own files hold, under its assets, never an
 * inline script or one from elsewhere.
 */
function clientPartsOf(page: Document, clientPage: string): readonly ClientPart[] {
  // A template's content is inert: nothing in it loads or runs while it is read.
  const inert = page.createElement("template");
  inert.innerHTML = clientPage;
  const parts: ClientPart[] = [];
  for (const part of inert.content.querySelectorAll("link[href], script[src]")) {
    const tag = part.tagName === "LINK" ? "link" : "script";
    const address = part.getAttribute(tag === "link" ? "href" : "src") ?? "";
    if (address.startsWith("/assets/")) {
      parts.push({
        tag,
        attributes: [...part.attributes].map(
          (attribute) => [attribute.name, attribute.value] as const,
        ),
      });
    }
  }
  return parts;
}

/** The query a client's script is run by, apart from the same address the loader ran. */
const clientRun = "client";

/**
 * Adds parts to page, each made anew so a script runs, with loader on its window for the client to
 * take: what RunParts.mount does in a browser. A script that does not load is told to onFailed by its
 * address, since the loader's page is down by then and the page would otherwise stay blank (the
 * owner's Mac, staging, 2026-10-29).
 */
export function mountClient(
  page: Document,
  run: {
    readonly loader: OrpheumLoader;
    readonly parts: readonly ClientPart[];
    readonly onFailed: (address: string) => void;
  },
): void {
  const { loader, parts, onFailed } = run;
  Reflect.set(page.defaultView ?? {}, loaderProperty, loader);
  for (const part of parts) {
    const made = page.createElement(part.tag);
    for (const [name, value] of part.attributes) {
      // A script by an address of its own: the loader and the client of one release are one build,
      // and a module the loader already ran is not run again by the same address. The worker finds
      // the file by its path alone.
      made.setAttribute(
        name,
        part.tag === "script" && name === "src" ? `${value}?${clientRun}` : value,
      );
    }
    if (part.tag === "script") {
      made.addEventListener(
        "error",
        () => {
          onFailed(made.getAttribute("src") ?? "");
        },
        { once: true },
      );
    }
    page.head.append(made);
  }
}

/** Throws ClientRefused when the core's answer names a side too old (D586 §6). */
function refuseIncompatible(result: CompatResult): void {
  const refusing = refusingAnswer(result);
  if (refusing !== undefined) {
    throw new ClientRefused("incompatible", refusalHappened("loader", refusing), refusing);
  }
}

/** manifest, unless the discovery refuses its version. */
function notRefused(manifest: ClientManifest, refused: readonly string[]): ClientManifest {
  if (refused.includes(manifest.version)) {
    throw new ClientRefused(
      "refusedVersion",
      `the discovery refuses the server's client, ${manifest.version}`,
    );
  }
  return manifest;
}

/**
 * The client's manifest and page, checked, and the first read and the dead ends' site the core
 * handed with them.
 */
interface Checked {
  readonly manifest: ClientManifest;
  readonly page: string;
  readonly firstRead: string | undefined;
  readonly deadEndSite: string | undefined;
}

/**
 * The client checked from the core's one start (D723 §1): its answer judged, its manifest and its
 * page checked, each by the same code as when asked apart (askedApart), the first read untouched.
 */
async function checkedFromStart(
  parts: RunParts,
  started: StartAnswered,
  refused: Promise<readonly string[]>,
): Promise<Checked> {
  refuseIncompatible(started.compat);
  if (started.manifest === undefined) {
    throw new ClientRefused("unsigned", "the server's start carried no client manifest");
  }
  const manifest = notRefused(
    await verifiedManifest(started.manifest, parts.fingerprint, parts.follow),
    await refused,
  );
  const page = await verifiedPage(started.page?.buffer, manifest);
  return { manifest, page, firstRead: started.firstRead, deadEndSite: started.deadEndSite };
}

/**
 * The client checked from the core's answers asked apart, as a core before the start is asked (D723
 * §4): the question and the manifest together, not one after another, for on a slow link each is a
 * round trip or more the page waits on (D486); then the page. No first read comes this way, nor
 * the dead ends' site: the page says it can be closed (D807 §4).
 */
async function askedApart(
  parts: RunParts,
  asker: CompatAsker,
  refused: Promise<readonly string[]>,
): Promise<Checked> {
  const asked = askCoreCompat(parts.send, asker);
  const checked = Promise.all([
    checkedManifest(parts.send, parts.fingerprint, parts.follow),
    refused,
  ]);
  // Its failure is thrown below, once the answer, which says more, is read.
  checked.catch(() => undefined);
  refuseIncompatible(await asked);
  const manifest = notRefused(...(await checked));
  const page = await checkedPage(parts.send, manifest);
  return { manifest, page, firstRead: undefined, deadEndSite: undefined };
}

/** The core's client, checked: the first read its core handed, and what runs it under a loader. */
export interface CheckedClient {
  /**
   * The fingerprint of the key the client was checked by: the one held, or the one the core proved
   * by the link (RunParts.byLink), for the origin to pin (D776 §11).
   */
  readonly fingerprint: string;
  /**
   * The first read the core's start answered with, its text unread (D723 §2), for the loader to hand
   * the client (OrpheumLoader.firstRead); undefined where the core answered none.
   */
  readonly firstRead: string | undefined;
  /**
   * Where a page with nowhere else to go sends its person, as the core's start named it (D807 §2),
   * for the loader to hand the client (OrpheumLoader.deadEndSite); undefined where it named none.
   */
  readonly deadEndSite: string | undefined;
  /** Runs the client on this page under loader. */
  readonly run: (loader: OrpheumLoader) => void;
}

/**
 * Checks the core's client, its manifest, version and page, and hands its files to the service
 * worker; returns what runs it on this page under a loader. With no fingerprint held, the core first
 * proves its key by the link it was reached by (provenFingerprint). The core is asked once, to start the
 * page (D723 §1): the floor alongside it (D486); a core that answers no start, as every one before
 * it, is asked each part apart, as before (§4). Throws ClientRefused, having run none of it, when
 * any check fails, so the loader's page still says why. The core's answer to whether it works with
 * this loader is judged first (D586 §6): one naming a side too old refuses the client before
 * anything else, since a client of another loader interface drew a black page (the owner's
 * production, 2026-11-29); a core too old to answer, as every one before the question was, is run
 * as before.
 */
export async function checkedClient(parts: RunParts): Promise<CheckedClient> {
  noteStep("loading the core's client");
  const asker: CompatAsker = {
    role: "loader",
    name: loaderName,
    speaks: loaderSpeaks,
    page: parts.inertPage,
  };
  const refused = parts.refusedVersions();
  // Its failure is thrown where it is awaited, once the core's answer, which says more, is read.
  refused.catch(() => undefined);
  const fingerprint = await provenFingerprint(parts);
  const proven = { ...parts, fingerprint };
  const started = await askCoreStart(parts.send, {
    asker,
    token: parts.token?.(),
    address: parts.location === undefined ? undefined : startAddressOf(parts.location),
  });
  const { manifest, page, firstRead, deadEndSite } =
    started === undefined
      ? await askedApart(proven, asker, refused)
      : await checkedFromStart(proven, started, refused);
  await parts.tellWorker({ kind: "orpheum-client-files", files: manifest.files });
  const clientParts = clientPartsOf(parts.inertPage, page);
  noteStep("the core's client is checked and ready to run");
  return {
    fingerprint,
    firstRead,
    deadEndSite,
    run: (loader) => {
      parts.mount(loader, clientParts);
    },
  };
}
