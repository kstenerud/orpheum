// SPDX-License-Identifier: MPL-2.0

import { fromBase64, keyFingerprint } from "./discovery.ts";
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

/** What each key signs: proof.RekeyMessage, the statement after the purpose's line. */
const messageHead = "orpheum-discovery-v1:rekey\n";

/** The statement's lines in their one order: proof's rekeySchema. */
const fields = ["core", "sequence", "old", "new", "made"] as const;

const encoder = new TextEncoder();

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

/** A statement read and both its signatures checked; undefined for any that is not one. */
async function readRekey(signed: SignedRekey): Promise<Rekey | undefined> {
  const statement = fromBase64(signed.statement);
  const rekey = readLines(new TextDecoder().decode(statement));
  const old = rekey && ed25519KeyOf(rekey.old);
  const next = rekey && ed25519KeyOf(rekey.next);
  if (rekey === undefined || old === undefined || next === undefined) {
    return undefined;
  }
  const head = encoder.encode(messageHead);
  const message = new Uint8Array(head.length + statement.length);
  message.set(head);
  message.set(statement, head.length);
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
