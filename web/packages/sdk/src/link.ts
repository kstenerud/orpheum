// SPDX-License-Identifier: MPL-2.0

/**
 * A core's link, `<origin>/<kind>#<secret>` (D776 §1), and what its secret derives (§12): reading and
 * writing it, the safe32 secret read in either case and folded, and the keys its root gives, the
 * hash a discovery locates the core by, the key an offer is proven under and the one the core's key
 * is proven by. Each is the Go one in discovery/link, discovery/safe32code and discovery/proof, byte
 * for byte; the tests hold the vectors of discovery/proof/testdata/link-v2.json.
 */

import { base64url, hmacSha256 } from "./discovery.ts";
import { discoveryPrefix } from "./discovery-message.ts";

/** The safe32 alphabet: discovery/safe32code's. */
export const safe32 = "0123456789abcdefghjkmnpqrstvwxyz";

/** A link's secret's length in safe32: safe32code.SecretLength, 145 bits (D776 §2). */
const secretLength = 29;

/** A link's kinds, its path's one letter (link.Kind…). */
export const linkKinds = {
  register: "r",
  together: "t",
  own: "s",
  pairing: "p",
} as const;

/** A link's kind. */
type LinkKind = (typeof linkKinds)[keyof typeof linkKinds];

const kinds: readonly string[] = Object.values(linkKinds);

function isLinkKind(text: string): text is LinkKind {
  return kinds.includes(text);
}

/** A link read: its canonical origin, its kind, and its secret in its one canonical form. */
export interface Link {
  readonly origin: string;
  readonly kind: LinkKind;
  readonly secret: string;
}

/** The confusables safe32 reads as what they look like: o as 0, i and l as 1, u as v. */
const folds: Readonly<Record<string, string>> = { o: "0", i: "1", l: "1", u: "v" };

/**
 * A link's secret as typed, in its one canonical form, lower case, folded; undefined when it is not
 * 29 characters of safe32, a dash or a space in it refused, not ignored: safe32code.ReadSecret.
 */
export function readSecret(typed: string): string | undefined {
  if (/[- \t\n\r]/u.test(typed)) {
    return undefined;
  }
  let read = "";
  for (const char of typed.toLowerCase()) {
    const folded = folds[char] ?? char;
    if (!safe32.includes(folded)) {
      return undefined;
    }
    read += folded;
  }
  return read.length === secretLength ? read : undefined;
}

const defaultPorts: Readonly<Record<string, string>> = { "https:": "443", "http:": "80" };

/** Whether parsed is an origin alone: no user, password, path, query or fragment. */
function isBare(parsed: URL): boolean {
  return (
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.search === "" &&
    parsed.hash === "" &&
    parsed.pathname === "/"
  );
}

/**
 * origin in its one canonical form, `scheme://host[:port]` in lower case, its default port dropped;
 * undefined when it is not an http or https origin alone, with no user, path, query or fragment:
 * proof.CanonicalOrigin.
 */
export function canonicalOrigin(origin: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return undefined;
  }
  const defaultPort = defaultPorts[parsed.protocol];
  if (!isBare(parsed) || defaultPort === undefined || parsed.hostname === "") {
    return undefined;
  }
  // URL drops the default port and lowers the host and scheme already.
  return parsed.port === "" || parsed.port === defaultPort
    ? `${parsed.protocol}//${parsed.hostname}`
    : `${parsed.protocol}//${parsed.hostname}:${parsed.port}`;
}

/**
 * The link address is, or undefined when it is none: an origin, a path of one letter of a kind in
 * either case, no query, and a secret after `#` (link.Read).
 */
export function readLink(address: string): Link | undefined {
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return undefined;
  }
  const kind = parsed.pathname.slice(1).toLowerCase();
  const secret = readSecret(parsed.hash.replace(/^#/u, ""));
  const origin = canonicalOrigin(parsed.origin);
  if (
    parsed.search !== "" ||
    parsed.username !== "" ||
    parsed.pathname.length !== 2 ||
    !isLinkKind(kind) ||
    secret === undefined ||
    origin === undefined
  ) {
    return undefined;
  }
  return { origin, kind, secret };
}

/** The link as it is shown and copied, lower case: link.Link's String. */
export function linkText(link: Link): string {
  return `${link.origin}/${link.kind}#${link.secret}`;
}

/** A link's root key and the context it binds, its origin's: proof.LinkRoot. */
export interface LinkRoot {
  readonly key: Uint8Array<ArrayBuffer>;
  /** `orpheum-link-v2\n` and the canonical origin. */
  readonly context: string;
}

const encoder = new TextEncoder();

/** The root of link's secret at its origin, HKDF-Extract with the origin's context as salt. */
export async function linkRoot(link: Pick<Link, "origin" | "secret">): Promise<LinkRoot> {
  const context = `orpheum-link-v2\n${link.origin}`;
  return { key: await hmacSha256(encoder.encode(context), link.secret), context };
}

/** HKDF-Expand of root for info, one block of 32 bytes. */
async function expand(root: LinkRoot, info: string): Promise<Uint8Array<ArrayBuffer>> {
  const message = new Uint8Array([...encoder.encode(info), 1]);
  return await hmacSha256(root.key, message);
}

/** The hash a discovery locates the core by for the link: LinkRoot.LocateHash. */
export async function linkLocateHash(root: LinkRoot): Promise<string> {
  return base64url(await expand(root, "orpheum-locate"));
}

/** The key an offer by the link is proven under: LinkRoot.OfferKey. */
export function linkOfferKey(root: LinkRoot): Promise<Uint8Array<ArrayBuffer>> {
  return expand(root, "orpheum-offer");
}

/** The key the core's key is proven to the link's holder under (LinkRoot's answerKey). */
export function linkAnswerKey(root: LinkRoot): Promise<Uint8Array<ArrayBuffer>> {
  return expand(root, "orpheum-answer");
}

/**
 * The proof of publicKey, the core's key's encoding, to a client that reached it directly by the
 * link and sent nonce: LinkRoot.DirectProof, base64url (D776 §10, §12).
 */
export async function directProofOf(
  root: LinkRoot,
  proven: {
    readonly coreId: string;
    readonly nonce: Uint8Array<ArrayBuffer>;
    readonly publicKey: Uint8Array<ArrayBuffer>;
  },
): Promise<string> {
  const message =
    `${discoveryPrefix}direct-key\n${proven.coreId}\n${root.context}\n` +
    `${base64url(proven.nonce)}\n${base64url(proven.publicKey)}`;
  return base64url(await hmacSha256(await linkAnswerKey(root), message));
}
