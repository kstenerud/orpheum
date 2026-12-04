// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { StringStorage } from "./browser-storage.ts";
import { followingKept } from "./loader-at-client-origin.tsx";
import type { LoaderConfig } from "./loader-config.ts";
import { keptCoreKey } from "./loader-one-origin.ts";

/** Go's chains of key changes (discovery/proof's rekey_vectors_test.go), as far as this test reads. */
interface RekeyVectors {
  readonly coreId: string;
  readonly keys: readonly { readonly fingerprint: string }[];
  readonly served: unknown;
}

const vectors = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../../discovery/proof/testdata/rekey-chain.json"),
    "utf8",
  ),
) as RekeyVectors;

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The vectors' fingerprint of key index. */
function fingerprintOf(index: number): string {
  const key = vectors.keys[index];
  if (key === undefined) {
    throw new Error(`no key ${String(index)} in the vectors`);
  }
  return key.fingerprint;
}

describe("a client origin's core whose key changed (D618 §4)", () => {
  it("follows the chain its core's own origin serves when the discovery is not reached, and keeps the key", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("the discovery is not reached")));
    const items = new Map<string, string>();
    const storage: StringStorage = {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
      removeItem: (key) => {
        items.delete(key);
      },
    };
    const config: LoaderConfig = {
      clientApi: "https://discovery.example/client/v1",
      hasRealms: false,
      clientOrigins: "https://{core}.client.example",
      loaderOrigin: "https://loader.example",
    };
    const core = { coreId: vectors.coreId, fingerprint: fingerprintOf(0) };
    const coreFetch = (request: Request): Promise<Response> =>
      Promise.resolve(
        new URL(request.url).pathname.endsWith("/rekeys")
          ? Response.json(vectors.served)
          : new Response(null, { status: 404 }),
      );
    const follow = followingKept({ config, storage }, core, coreFetch);
    expect(await follow.follows(fingerprintOf(0), fingerprintOf(2))).toBe(true);
    expect(JSON.parse(items.get(keptCoreKey) ?? "null")).toEqual({
      coreId: vectors.coreId,
      fingerprint: fingerprintOf(2),
      realm: "",
    });
  });
});
