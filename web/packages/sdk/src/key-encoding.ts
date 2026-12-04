// SPDX-License-Identifier: MPL-2.0

/**
 * A core's key as it travels, read as Go's proof.ParseKey reads it (D617 §1): exactly 32 bytes are an
 * Ed25519 key, bare, whatever they are; any other length is two SSH strings (RFC 4251 §5), the
 * algorithm's word and its key, with nothing after them. A typed key naming ed25519 is no key, so no
 * key has two encodings, and a word this build does not know is refused by name, so a person is told
 * to reload rather than that the server is not the one they meant (D617 §3).
 */

/** The algorithm of a key sent as its 32 bytes, bare: the only one admitted now (D617 §9). */
export const ed25519Algorithm = "ed25519";

const ed25519KeyBytes = 32;
/** The longest encoding of a key taken: proof.MaxKeyEncodingBytes. */
const maxKeyEncodingBytes = 4096;
const maxWordChars = 32;
/** A typed encoding's length prefix: 4 bytes, big-endian, as SSH writes a string. */
const lengthBytes = 4;
const word = /^[a-z0-9-]+$/u;

/**
 * The words a typed key may name, with their keys' exact lengths: a closed set, grown only by a
 * decision, as Go's registry is. None is admitted now; mldsa65 and ed25519-mldsa65 are reserved.
 */
const typedAlgorithms: ReadonlyMap<string, number> = new Map();

/** A key read: its algorithm's word, its encoding, and the algorithm's own key bytes within it. */
export interface ParsedKey {
  readonly algorithm: string;
  readonly encoding: Uint8Array<ArrayBuffer>;
  readonly public: Uint8Array<ArrayBuffer>;
}

/** What reading a key gives: the key, or why it is none. */
export type KeyReading =
  | { readonly key: ParsedKey }
  | { readonly refused: "not-a-key" }
  | {
      readonly refused: "unknown-algorithm";
      readonly word: string;
      /** What a person is told (wording the owner's, per ui.md; D617 §3). */
      readonly text: string;
    };

/** What a person is told of a server whose key is of an algorithm this page does not know. */
const unknownAlgorithmText = "This server uses a newer kind of key. Reload the page to update.";

/**
 * Reads a core's key from its encoding, under the typed words of typed (the registry, but for a
 * test's).
 */
export function parseKey(
  encoding: Uint8Array<ArrayBuffer>,
  typed: ReadonlyMap<string, number> = typedAlgorithms,
): KeyReading {
  if (encoding.length === ed25519KeyBytes) {
    const kept = encoding.slice();
    return { key: { algorithm: ed25519Algorithm, encoding: kept, public: kept } };
  }
  if (encoding.length > maxKeyEncodingBytes) {
    return { refused: "not-a-key" };
  }
  const read = readTyped(encoding);
  if (read === undefined) {
    return { refused: "not-a-key" };
  }
  const keyBytes = typed.get(read.algorithm);
  if (keyBytes === undefined) {
    return { refused: "unknown-algorithm", word: read.algorithm, text: unknownAlgorithmText };
  }
  if (read.key.length !== keyBytes) {
    return { refused: "not-a-key" };
  }
  const kept = encoding.slice();
  return { key: { algorithm: read.algorithm, encoding: kept, public: kept.slice(-keyBytes) } };
}

/**
 * The Ed25519 key an encoding reads as, for the one check this page makes; undefined for an encoding
 * that is no key, or a key of another algorithm, which this page checks nothing under.
 */
export function ed25519KeyOf(
  encoding: Uint8Array<ArrayBuffer>,
): Uint8Array<ArrayBuffer> | undefined {
  const reading = parseKey(encoding);
  return "key" in reading && reading.key.algorithm === ed25519Algorithm
    ? reading.key.public
    : undefined;
}

/**
 * A typed encoding's word and key: two SSH strings with nothing after them, the word one of a-z, 0-9
 * and "-", and never ed25519, whose key has no typed form; undefined when it is not one.
 */
function readTyped(
  encoding: Uint8Array<ArrayBuffer>,
): { readonly algorithm: string; readonly key: Uint8Array<ArrayBuffer> } | undefined {
  const named = readString(encoding, 0);
  const key = named && readString(encoding, named.end);
  if (named === undefined || key?.end !== encoding.length) {
    return undefined;
  }
  const algorithm = new TextDecoder().decode(named.value);
  if (algorithm.length > maxWordChars || !word.test(algorithm) || algorithm === ed25519Algorithm) {
    return undefined;
  }
  return { algorithm, key: key.value };
}

/** The SSH string at start in data, and where it ends; undefined when there is none. */
function readString(
  data: Uint8Array<ArrayBuffer>,
  start: number,
): { readonly value: Uint8Array<ArrayBuffer>; readonly end: number } | undefined {
  if (data.length - start < lengthBytes) {
    return undefined;
  }
  const length = new DataView(data.buffer, data.byteOffset + start, lengthBytes).getUint32(0);
  const end = start + lengthBytes + length;
  if (end > data.length) {
    return undefined;
  }
  return { value: data.slice(start + lengthBytes, end), end };
}
