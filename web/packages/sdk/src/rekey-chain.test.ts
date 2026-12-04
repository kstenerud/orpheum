// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import { clientManifestMessage, verifyClientManifest } from "./client-manifest.ts";
import { fromBase64 } from "./discovery.ts";
import {
  coreKeyFollowing,
  followingKey,
  rekeysOf,
  type RekeySource,
  type SignedRekey,
  walkRekeyChain,
} from "./rekey-chain.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The chains Go's discovery/proof writes and checks (D617 §6.6), its statements as served. */
interface RekeyVectors {
  readonly coreId: string;
  readonly keys: readonly {
    readonly seed: string;
    readonly encoding: string;
    readonly fingerprint: string;
  }[];
  readonly statements: readonly SignedRekey[];
  readonly served: unknown;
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

/** A source that answers body, as a discovery or the core's origin serving its chain does. */
function serving(body: unknown): RekeySource {
  return () => Promise.resolve(body);
}

/** A source that cannot be reached. */
const unreached: RekeySource = () => Promise.reject(new Error("unreached"));

describe("following a core's change of key (D618 §4)", () => {
  it("reads the chain as a discovery and the core's own origin serve it, and walks it", async () => {
    const chain = rekeysOf(vectors.served);
    expect(chain).toHaveLength(2);
    const walk = { coreId: vectors.coreId, held: fingerprintOf(0), shown: fingerprintOf(2) };
    expect(await walkRekeyChain({ ...walk, chain: chain ?? [] })).toBe(fingerprintOf(2));
    expect(rekeysOf({ rekeys: [{ statement: "x" }] })).toBeUndefined();
    expect(rekeysOf({})).toBeUndefined();
  });

  it("takes a key the chain proves, from the core's origin when the discovery is not reached", async () => {
    const onFollowed = vi.fn();
    const follow = followingKey({
      coreId: vectors.coreId,
      sources: [unreached, serving(vectors.served)],
      onFollowed,
    });
    expect(await follow.follows(fingerprintOf(0), fingerprintOf(2))).toBe(true);
    expect(onFollowed).toHaveBeenCalledWith(fingerprintOf(2));
    expect(follow.followedFrom(fingerprintOf(0))).toBe(fingerprintOf(2));
  });

  it("refuses a key no chain proves, and keeps nothing", async () => {
    const onFollowed = vi.fn();
    const follow = followingKey({
      coreId: vectors.coreId,
      sources: [serving({ rekeys: [] }), unreached],
      onFollowed,
    });
    expect(await follow.follows(fingerprintOf(0), fingerprintOf(2))).toBe(false);
    expect(await follow.follows(fingerprintOf(0), fingerprintOf(3))).toBe(false);
    expect(onFollowed).not.toHaveBeenCalled();
    expect(follow.followedFrom(fingerprintOf(0))).toBe(fingerprintOf(0));
  });

  it("asks the discovery at the core's rekeys path, with the protocol's version", async () => {
    const asked: Request[] = [];
    const follow = coreKeyFollowing({
      client: {
        clientApi: "https://discovery.example/client/v1",
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          asked.push(new Request(input, init));
          return Promise.resolve(Response.json(vectors.served));
        },
      },
      coreId: vectors.coreId,
    });
    expect(await follow.follows(fingerprintOf(0), fingerprintOf(2))).toBe(true);
    expect(asked.map((request) => [request.method, request.url])).toEqual([
      ["GET", `https://discovery.example/client/v1/cores/${vectors.coreId}/rekeys`],
    ]);
    expect(asked[0]?.headers.get("Orpheum-Discovery-Protocol")).toBe("1.0");
  });

  it("takes the core's manifest signed by its next key only where the chain proves the change", async () => {
    const key = vectors.keys[2];
    if (key === undefined) {
      throw new Error("no key 2 in the vectors");
    }
    // An Ed25519 private key's PKCS #8 form: its fixed head, then the seed.
    const head = fromBase64("MC4CAQAwBQYDK2VwBCIEIA");
    const pkcs8 = new Uint8Array([...head, ...fromBase64(key.seed)]);
    const signer = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", false, ["sign"]);
    const manifest = new TextEncoder().encode('{"files":[]}');
    const signature = new Uint8Array(
      await crypto.subtle.sign("Ed25519", signer, clientManifestMessage(manifest)),
    );
    const checked = {
      publicKey: fromBase64(key.encoding),
      fingerprint: fingerprintOf(0),
      manifest,
      signature,
    };
    const proving = followingKey({ coreId: vectors.coreId, sources: [serving(vectors.served)] });
    const unproving = followingKey({ coreId: vectors.coreId, sources: [serving({ rekeys: [] })] });
    expect(await verifyClientManifest(checked)).toBe(false);
    expect(await verifyClientManifest({ ...checked, follow: unproving })).toBe(false);
    expect(await verifyClientManifest({ ...checked, follow: proving })).toBe(true);
  });
});
