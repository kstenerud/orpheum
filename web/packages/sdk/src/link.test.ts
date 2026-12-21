// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import { base64url, fromBase64, keyProofOf, offerProof } from "./discovery.ts";
import {
  canonicalOrigin,
  directProofOf,
  linkAnswerKey,
  linkLocateHash,
  linkOfferKey,
  linkRoot,
  linkText,
  readLink,
  readSecret,
} from "./link.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

interface LinkCase {
  readonly origin: string;
  readonly coreId: string;
  readonly secret: string;
  readonly secretAsTyped: string;
  readonly prk: string;
  readonly locateHash: string;
  readonly offerFingerprint: string;
  readonly offerProof: string;
  readonly publicKey: string;
  readonly answerMessage: string;
  readonly keyProof: string;
  readonly nonce: string;
  readonly directProof: string;
}

/** D776 §12's vectors, computed apart from both implementations, which the Go tests hold too. */
const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../discovery/proof/testdata/link-v2.json", import.meta.url),
    "utf8",
  ),
) as { readonly cases: readonly LinkCase[] };

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("link-v2 vectors", () => {
  it("has cases", () => {
    expect(vectors.cases.length).toBeGreaterThan(0);
  });

  for (const each of vectors.cases) {
    describe(each.origin, () => {
      it("reads the secret as typed to its canonical form", () => {
        expect(readSecret(each.secretAsTyped)).toBe(each.secret);
      });

      it("derives the root, the locate hash and the offer's proof", async () => {
        const root = await linkRoot(each);
        expect(hex(root.key)).toBe(each.prk);
        expect(await linkLocateHash(root)).toBe(each.locateHash);
        expect(await offerProof(await linkOfferKey(root), each.offerFingerprint)).toBe(
          each.offerProof,
        );
      });

      it("proves the core's key over an answer and to a direct path", async () => {
        const root = await linkRoot(each);
        const publicKey = fromBase64(each.publicKey);
        expect(
          base64url(
            await keyProofOf(await linkAnswerKey(root), publicKey, fromBase64(each.answerMessage)),
          ),
        ).toBe(each.keyProof);
        expect(
          await directProofOf(root, {
            coreId: each.coreId,
            nonce: fromBase64(each.nonce),
            publicKey,
          }),
        ).toBe(each.directProof);
      });
    });
  }
});

describe("readSecret", () => {
  const secret = "90npxjygztdqxhj9zprnf7ssht1pk";

  it("folds o, i, l and u, in either case", () => {
    expect(readSecret("9onpxjygztdqxhj9zprnf7ssht1pk")).toBe(secret);
    expect(readSecret("90NPXJYGZTDQXHJ9ZPRNF7SSHTIPK")).toBe(secret);
    expect(readSecret("u".repeat(29))).toBe("v".repeat(29));
  });

  it("refuses a dash or a space, a wrong length and a letter outside safe32", () => {
    expect(readSecret(`${secret.slice(0, 10)}-${secret.slice(10)}`)).toBeUndefined();
    expect(readSecret(`${secret.slice(0, 10)} ${secret.slice(10)}`)).toBeUndefined();
    expect(readSecret(secret.slice(1))).toBeUndefined();
    expect(readSecret(`${secret}0`)).toBeUndefined();
    expect(readSecret(`${secret.slice(1)}!`)).toBeUndefined();
  });
});

describe("canonicalOrigin", () => {
  it("lowers the case and drops the default port", () => {
    expect(canonicalOrigin("HTTPS://Home.Example:443")).toBe("https://home.example");
    expect(canonicalOrigin("http://home.example:80")).toBe("http://home.example");
    expect(canonicalOrigin("https://home.example:8443")).toBe("https://home.example:8443");
    expect(canonicalOrigin("https://[::1]:8443")).toBe("https://[::1]:8443");
  });

  it("refuses anything but an http or https origin alone", () => {
    expect(canonicalOrigin("ftp://home.example")).toBeUndefined();
    expect(canonicalOrigin("https://user@home.example")).toBeUndefined();
    expect(canonicalOrigin("https://home.example/r")).toBeUndefined();
    expect(canonicalOrigin("https://home.example?q")).toBeUndefined();
    expect(canonicalOrigin("https://home.example#x")).toBeUndefined();
    expect(canonicalOrigin("not an origin")).toBeUndefined();
  });
});

describe("readLink", () => {
  const secret = "90npxjygztdqxhj9zprnf7ssht1pk";

  it("reads each kind, its path and secret in either case, and writes it lower case", () => {
    for (const kind of ["r", "t", "s", "p"]) {
      const link = readLink(`HTTPS://C.EXAMPLE/${kind.toUpperCase()}#${secret.toUpperCase()}`);
      expect(link).toEqual({ origin: "https://c.example", kind, secret });
      expect(link === undefined ? "" : linkText(link)).toBe(`https://c.example/${kind}#${secret}`);
    }
  });

  it("refuses the old form, another path, a query and a bad secret", () => {
    expect(readLink(`https://c.example/register#core.${secret}.fp`)).toBeUndefined();
    expect(readLink(`https://c.example/register#${secret}`)).toBeUndefined();
    expect(readLink(`https://c.example/x#${secret}`)).toBeUndefined();
    expect(readLink(`https://c.example/r?a=1#${secret}`)).toBeUndefined();
    expect(readLink(`https://c.example/r#${secret.slice(1)}`)).toBeUndefined();
    expect(readLink(`https://u@c.example/r#${secret}`)).toBeUndefined();
  });
});
