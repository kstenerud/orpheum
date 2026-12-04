// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import { type SignedRekey, walkRekeyChain } from "./rekey-chain.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The chains Go's discovery/proof writes and checks (D617 §6.6), its statements as served. */
interface RekeyVectors {
  readonly coreId: string;
  readonly keys: readonly { readonly fingerprint: string }[];
  readonly statements: readonly SignedRekey[];
  readonly walks: readonly {
    readonly name: string;
    readonly held: number;
    readonly shown: number;
    readonly chain: readonly number[];
    readonly isReached: boolean;
  }[];
}

const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../discovery/proof/testdata/rekey-chain.json", import.meta.url),
    "utf8",
  ),
) as RekeyVectors;

/** The fingerprint of the vectors' key at index. */
function fingerprintOf(index: number): string {
  const key = vectors.keys[index];
  if (key === undefined) {
    throw new Error(`no key ${String(index)} in the vectors`);
  }
  return key.fingerprint;
}

describe("walking a core's chain of key changes (D617 §6.6)", () => {
  it.each(vectors.walks)("$name", async (walk) => {
    const chain = walk.chain.map((index) => {
      const signed = vectors.statements[index];
      if (signed === undefined) {
        throw new Error(`no statement ${String(index)} in the vectors`);
      }
      return signed;
    });
    const shown = fingerprintOf(walk.shown);
    const reached = await walkRekeyChain({
      coreId: vectors.coreId,
      held: fingerprintOf(walk.held),
      shown,
      chain,
    });
    expect(reached).toBe(walk.isReached ? shown : undefined);
  });
});
