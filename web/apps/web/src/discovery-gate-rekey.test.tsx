// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { readFileSync } from "node:fs";
import path from "node:path";

import { connectThrough, type KeptCore } from "@orpheum/sdk/core-target";
import { answerMessage, base64url, fromBase64, keyProofOf } from "@orpheum/sdk/discovery";
import { linkAnswerKey, linkRoot, type Link } from "@orpheum/sdk/link";
import type { Signaller } from "@orpheum/sdk/rtc-connect";
import type { RtcTransport } from "@orpheum/sdk/rtc-transport";
import { afterEach, describe, expect, it } from "vitest";

import { DiscoveryGate } from "./discovery-gate.tsx";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import type { GateParts } from "./discovery-reach.ts";

/** Go's chains of key changes (discovery/proof's rekey_vectors_test.go), as far as this test reads. */
interface RekeyVectors {
  readonly coreId: string;
  readonly keys: readonly {
    readonly seed: string;
    readonly encoding: string;
    readonly fingerprint: string;
  }[];
  readonly served: unknown;
}

const vectors = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../../discovery/proof/testdata/rekey-chain.json"),
    "utf8",
  ),
) as RekeyVectors;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The vectors' key at index. */
function keyOf(index: number): RekeyVectors["keys"][number] {
  const key = vectors.keys[index];
  if (key === undefined) {
    throw new Error(`no key ${String(index)} in the vectors`);
  }
  return key;
}

/** The link the device opens, to a core it reached before by key 0. */
const link: Link = {
  origin: `https://${vectors.coreId}.clients.example`,
  kind: "t",
  secret: "0123456789abcdefghjkmnpqrstvw",
};

/**
 * The core's answer to an offer, signed by the vectors' key 2, the core's key two changes on, and
 * that key proven by the link (D776 §12).
 */
async function answerByKey2(): Promise<unknown> {
  // An Ed25519 private key's PKCS #8 form: its fixed head, then the seed.
  const pkcs8 = new Uint8Array([
    ...fromBase64("MC4CAQAwBQYDK2VwBCIEIA"),
    ...fromBase64(keyOf(2).seed),
  ]);
  const signer = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", false, ["sign"]);
  const answer = { coreId: vectors.coreId, offerId: "1", offerFingerprint: "sha-256 AB:CD" };
  // An answer proven by a link carries one SHA-256 fingerprint of its own (D776 §12).
  const sdp = "v=0\r\na=fingerprint:sha-256 EF:01\r\n";
  const message = new TextEncoder().encode(answerMessage({ ...answer, sdp }));
  const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", signer, message));
  const answerKey = await linkAnswerKey(await linkRoot(link));
  const keyProof = await keyProofOf(answerKey, fromBase64(keyOf(2).encoding), message);
  return {
    answers: [
      {
        offerId: "1",
        sdp,
        signature: base64url(signature),
        publicKey: keyOf(2).encoding,
        keyProof: base64url(keyProof),
      },
    ],
  };
}

describe("a discovery's gate reaching a core whose key changed since its link (D618 §4)", () => {
  it("takes the answer of the key the core's chain proves, and keeps the core by it", async () => {
    const located = { coreId: vectors.coreId, bootstrapToken: "a-bootstrap-token", iceServers: [] };
    const answered = await answerByKey2();
    const bodies: readonly (readonly [string, unknown])[] = [
      ["/locate", located],
      ["/offer", answered],
      [`/cores/${vectors.coreId}/rekeys`, vectors.served],
    ];
    const fetched: typeof fetch = (url) => {
      const address = url instanceof Request ? url.url : url.toString();
      const body = bodies.find(([ending]) => address.endsWith(ending))?.[1];
      return Promise.resolve(
        body === undefined ? new Response(null, { status: 404 }) : Response.json(body),
      );
    };
    // The SDK's own way through the discovery, its WebRTC connection a fake making one offer.
    const rtc = async (signaller: Signaller): Promise<RtcTransport> => {
      await signaller({ type: "offer", sdp: "v=0\r\na=fingerprint:sha-256 AB:CD\r\n" });
      return { close: () => undefined } as unknown as RtcTransport;
    };
    const connect: typeof connectThrough = (client, target, options) =>
      connectThrough(client, target, { ...options, connect: rtc });
    const connected: KeptCore[] = [];
    const parts: GateParts = {
      client: { clientApi: "https://discovery.example/client/v1", fetch: fetched },
      sessionOf: () => undefined,
      hasRealms: false,
      realmStorage: undefined,
      onConnected: (core) => {
        connected.push(core);
      },
      forgetCore: () => undefined,
      reachWays: { connect },
    };
    const start = {
      kind: "link",
      link,
      coreId: vectors.coreId,
      fingerprint: keyOf(0).fingerprint,
    } as const;
    mounted = await mount(<DiscoveryGate start={start} parts={parts} />);
    await settleUntil(() => connected.length > 0);
    expect(connected).toEqual([{ coreId: vectors.coreId, fingerprint: keyOf(2).fingerprint }]);
  });
});
