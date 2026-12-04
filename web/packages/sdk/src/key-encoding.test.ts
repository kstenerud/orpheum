// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import { base64url, fromBase64, keyFingerprint } from "./discovery.ts";
import { ed25519Algorithm, parseKey } from "./key-encoding.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The vectors Go's discovery/proof reads too (D617 §1). */
interface KeyVectors {
  readonly testAlgorithm: { readonly word: string; readonly keyBytes: number };
  readonly keys: readonly {
    readonly name: string;
    readonly encoding: string;
    readonly algorithm?: string;
    readonly fingerprint?: string;
    readonly refused?: string;
    readonly word?: string;
  }[];
}

const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../discovery/proof/testdata/key-encoding.json", import.meta.url),
    "utf8",
  ),
) as KeyVectors;

/** The registry the vectors are read under: their test algorithm alone, which no build admits. */
const testRegistry = new Map([[vectors.testAlgorithm.word, vectors.testAlgorithm.keyBytes]]);

/** word and key as two SSH strings, a typed key's encoding. */
function typed(word: string, key: Uint8Array): Uint8Array<ArrayBuffer> {
  const named = new TextEncoder().encode(word);
  const encoding = new Uint8Array(8 + named.length + key.length);
  const view = new DataView(encoding.buffer);
  view.setUint32(0, named.length);
  encoding.set(named, 4);
  view.setUint32(4 + named.length, key.length);
  encoding.set(key, 8 + named.length);
  return encoding;
}

describe("a core's key encoding (D617 §1)", () => {
  it("reads every vector as Go's proof.ParseKey does, and fingerprints its encoding", async () => {
    for (const vector of vectors.keys) {
      const reading = parseKey(fromBase64(vector.encoding), testRegistry);
      if (vector.refused === undefined) {
        expect("key" in reading ? reading.key.algorithm : reading, vector.name).toBe(
          vector.algorithm,
        );
        if ("key" in reading) {
          expect(await keyFingerprint(reading.key.encoding), vector.name).toBe(vector.fingerprint);
          expect(base64url(reading.key.encoding), vector.name).toBe(vector.encoding);
        }
      } else {
        expect("refused" in reading ? reading.refused : reading, vector.name).toBe(vector.refused);
        if ("word" in reading) {
          expect(reading.word, vector.name).toBe(vector.word);
        }
      }
    }
  });

  it("takes exactly 32 bytes as Ed25519, even bytes that would read as typed", () => {
    const looksTyped = typed("ab", new Uint8Array(22));
    expect(looksTyped.length).toBe(32);
    const reading = parseKey(looksTyped, new Map([["ab", 22]]));
    expect("key" in reading && reading.key.algorithm).toBe(ed25519Algorithm);
    for (const length of [0, 31, 33, 64]) {
      expect(parseKey(new Uint8Array(length))).toEqual({ refused: "not-a-key" });
    }
  });

  it("refuses a word it does not know by name, telling a person to reload", () => {
    const reading = parseKey(typed("mldsa65", new Uint8Array(1952)));
    expect(reading).toEqual({
      refused: "unknown-algorithm",
      word: "mldsa65",
      text: "This server uses a newer kind of key. Reload the page to update.",
    });
    for (const word of ["", "MLDSA65", "ml.dsa", "a".repeat(33)]) {
      expect(parseKey(typed(word, new Uint8Array(40))), word).toEqual({ refused: "not-a-key" });
    }
    expect(parseKey(typed("a", new Uint8Array(4096)))).toEqual({ refused: "not-a-key" });
  });
});
