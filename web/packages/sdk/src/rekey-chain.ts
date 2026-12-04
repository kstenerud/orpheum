// SPDX-License-Identifier: MPL-2.0

import { createApi } from "./client.ts";
import { purposeMessage } from "./discovery-message.ts";
import { type DiscoveryClient, fromBase64, getFromDiscovery, keyFingerprint } from "./discovery.ts";
import { isEd25519SignatureOf } from "./ed25519.ts";
import { ed25519KeyOf } from "./key-encoding.ts";

/** A core's change of key, as the discovery serves it: proof.SignedRekey, its bytes in base64. */
export interface SignedRekey {
  readonly statement: string;
  readonly oldSignature: string;
  readonly newSignature: string;
}

/** A holder's walk: the core, the fingerprint it holds, the one it is shown, and the chain served. */
export interface RekeyWalk {
  readonly coreId: string;
  readonly held: string;
  readonly shown: string;
  readonly chain: readonly SignedRekey[];
}

/** A statement's lines, read: proof.Rekey, its keys as their encodings. */
interface Rekey {
  readonly coreId: string;
  readonly old: Uint8Array<ArrayBuffer>;
  readonly next: Uint8Array<ArrayBuffer>;
}

/** The statement's lines in their one order: proof's rekeySchema. */
const fields = ["core", "sequence", "old", "new", "made"] as const;

/**
 * Walks a core's chain of key changes from the fingerprint held to the fingerprint shown (D617 §6.6):
 * each step a statement for this core whose old key hashes to where the walk stands, signed by both
 * its keys. It gives the fingerprint shown once the walk reaches it, the one a household may then
 * keep; undefined, which blocks the client until a fresh link (D292 §4), when no chain reaches it,
 * when a link is broken, or when two statements leave one key for two (an equivocation, §6.7).
 */
export async function walkRekeyChain({
  coreId,
  held,
  shown,
  chain,
}: RekeyWalk): Promise<string | undefined> {
  const steps: { readonly old: string; readonly next: string }[] = [];
  for (const signed of chain) {
    const rekey = await readRekey(signed);
    if (rekey?.coreId === coreId) {
      steps.push({ old: await keyFingerprint(rekey.old), next: await keyFingerprint(rekey.next) });
    }
  }
  let at = held;
  for (let walked = 0; walked < steps.length && at !== shown; walked++) {
    const from = steps.filter((step) => step.old === at);
    const [step] = from;
    if (step === undefined || from.some((other) => other.next !== step.next)) {
      return undefined;
    }
    at = step.next;
  }
  return at === shown && at !== held ? shown : undefined;
}

/** Where a discovery's client API serves a core's chain: discoveryproto.RekeysPath. */
export function rekeysPath(coreId: string): string {
  return `/cores/${coreId}/rekeys`;
}

/**
 * The chain a discovery's or a core's answer carries: discoveryproto.RekeysResponse, the one reader of
 * its wire form; undefined for a body that is not one.
 */
export function rekeysOf(body: unknown): readonly SignedRekey[] | undefined {
  const rekeys: unknown =
    typeof body === "object" && body !== null ? Reflect.get(body, "rekeys") : undefined;
  if (!Array.isArray(rekeys)) {
    return undefined;
  }
  const chain: SignedRekey[] = [];
  for (const each of Array.from<unknown>(rekeys)) {
    const field = (name: string): unknown =>
      typeof each === "object" && each !== null ? Reflect.get(each, name) : undefined;
    const [statement, oldSignature, newSignature] = [
      field("statement"),
      field("oldSignature"),
      field("newSignature"),
    ];
    if (
      typeof statement !== "string" ||
      typeof oldSignature !== "string" ||
      typeof newSignature !== "string"
    ) {
      return undefined;
    }
    chain.push({ statement, oldSignature, newSignature });
  }
  return chain;
}

/** Asks one place for a core's chain: the body it answered, or a throw when it could not be asked. */
export type RekeySource = () => Promise<unknown>;

/** The discovery as a source of the core's chain: its client API's rekeysPath. */
export function discoveryRekeys(client: DiscoveryClient, coreId: string): RekeySource {
  return async () => await getFromDiscovery(client, rekeysPath(coreId));
}

/** The core's own origin as a source of its chain: its GET /rekeys, asked over send (D618 §4). */
export function coreRekeys(send: (request: Request) => Promise<Response>): RekeySource {
  return async () => {
    const { data } = await createApi({ getToken: () => undefined, fetch: send }).GET("/rekeys");
    return data;
  };
}

/**
 * The follow of a core's key a client checks the core's signatures with: the chain asked of the
 * discovery first, and of the core's own origin over coreFetch, where the client has a path to it, when
 * the discovery gives none that proves the change; onFollowed told the fingerprint to keep.
 */
export function coreKeyFollowing(follow: {
  readonly client: DiscoveryClient;
  readonly coreId: string;
  readonly coreFetch?: ((request: Request) => Promise<Response>) | undefined;
  readonly onFollowed?: ((fingerprint: string) => void) | undefined;
}): KeyFollowing {
  const { client, coreId, coreFetch, onFollowed } = follow;
  const fromDiscovery = discoveryRekeys(client, coreId);
  return followingKey({
    coreId,
    sources: coreFetch === undefined ? [fromDiscovery] : [fromDiscovery, coreRekeys(coreFetch)],
    onFollowed,
  });
}

/** How a client follows its core's change of key (D618 §4): where the chain is asked, and who keeps. */
export interface KeyFollow {
  readonly coreId: string;
  /** Asked in order, the discovery first, the core's own origin after: the first chain that proves wins. */
  readonly sources: readonly RekeySource[];
  /** Told the fingerprint a chain proved, for the client to keep in place of the one it held. */
  readonly onFollowed?: ((fingerprint: string) => void) | undefined;
}

/** Whether a client holding one fingerprint may take a key whose fingerprint is another. */
export interface KeyFollowing {
  readonly follows: (held: string, shown: string) => Promise<boolean>;
  /** The fingerprint a chain last proved held changed to; held itself when none has. */
  readonly followedFrom: (held: string) => string;
}

/**
 * A client's follow of its core's key: a key it is shown that is not the one it holds is taken only
 * when a chain asked of the sources walks from the held to the shown (walkRekeyChain). The chain is
 * signed by the keys, so a source can withhold it but not alter it: each is asked until one proves
 * the change, and none proving it leaves the key refused. A change proven once is not asked again.
 */
export function followingKey(follow: KeyFollow): KeyFollowing {
  const proven = new Set<string>();
  const latest = new Map<string, string>();
  return {
    followedFrom: (held) => latest.get(held) ?? held,
    follows: async (held, shown) => {
      if (proven.has(`${held} ${shown}`)) {
        return true;
      }
      for (const source of follow.sources) {
        const chain = rekeysOf(await source().catch(() => undefined));
        const reached =
          chain && (await walkRekeyChain({ coreId: follow.coreId, held, shown, chain }));
        if (reached !== undefined) {
          proven.add(`${held} ${shown}`);
          latest.set(held, reached);
          follow.onFollowed?.(reached);
          return true;
        }
      }
      return false;
    },
  };
}

/** A statement read and both its signatures checked; undefined for any that is not one. */
async function readRekey(signed: SignedRekey): Promise<Rekey | undefined> {
  const statement = fromBase64(signed.statement);
  const rekey = readLines(new TextDecoder().decode(statement));
  const old = rekey && ed25519KeyOf(rekey.old);
  const next = rekey && ed25519KeyOf(rekey.next);
  if (rekey === undefined || old === undefined || next === undefined) {
    return undefined;
  }
  // What each key signs: proof.RekeyMessage, the statement after the purpose's line.
  const message = purposeMessage("rekey", statement);
  const isSigned =
    (await isEd25519SignatureOf(old, fromBase64(signed.oldSignature), message)) &&
    (await isEd25519SignatureOf(next, fromBase64(signed.newSignature), message));
  return isSigned ? rekey : undefined;
}

/** A statement's strict lines, as trust.Schema.Parse reads them; undefined for any other text. */
function readLines(text: string): Rekey | undefined {
  if (!text.endsWith("\n")) {
    return undefined;
  }
  const [header, ...rows] = text.slice(0, -1).split("\n");
  if (header !== "orpheum-signed core-rekey 1" || rows.length !== fields.length) {
    return undefined;
  }
  const values = rows.map((row, index) => {
    const name = `${fields[index] ?? ""} `;
    return row.startsWith(name) ? row.slice(name.length) : "";
  });
  const [coreId = "", sequence = "", old = "", next = ""] = values;
  if (values.includes("") || !/^[1-9][0-9]*$/u.test(sequence)) {
    return undefined;
  }
  return { coreId, old: fromBase64(old), next: fromBase64(next) };
}
