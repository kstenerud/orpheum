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
import type { GateParts } from "./discovery-reach.ts";
import type { Start } from "./discovery-start.ts";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";

/*
 * A link's core reached over WebRTC proves its key by the link in its answer (D776 §12): the gate
 * takes the answer, and pins the key, only so; one this origin pinned is never replaced (§11).
 */

/** Go's chains of key changes (discovery/proof's rekey_vectors_test.go), its keys alone read here. */
interface KeyVectors {
  readonly coreId: string;
  readonly keys: readonly {
    readonly seed: string;
    readonly encoding: string;
    readonly fingerprint: string;
  }[];
}

const vectors = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, "../../../../discovery/proof/testdata/rekey-chain.json"),
    "utf8",
  ),
) as KeyVectors;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The vectors' key at index. */
function keyOf(index: number): KeyVectors["keys"][number] {
  const key = vectors.keys[index];
  if (key === undefined) {
    throw new Error(`no key ${String(index)} in the vectors`);
  }
  return key;
}

/** The link the device opens. */
const link: Link = {
  origin: `https://${vectors.coreId}.clients.example`,
  kind: "t",
  secret: "0123456789abcdefghjkmnpqrstvw",
};

/** Another link, to the same core, whose proof is not this link's. */
const anotherLink: Link = { ...link, secret: "abcdefghjkmnpqrstvwxyz0123456" };

/** The one SHA-256 fingerprint an answer proven by a link carries of its own (D776 §12). */
const oneFingerprint = "v=0\r\na=fingerprint:sha-256 EF:01\r\n";

/**
 * The core's answer to an offer, signed by the vectors' key 0 with sdp, its key proven by provenBy,
 * or carrying no proof where provenBy is undefined.
 */
async function answerOf(sdp: string, provenBy: Link | undefined): Promise<unknown> {
  // An Ed25519 private key's PKCS #8 form: its fixed head, then the seed.
  const pkcs8 = new Uint8Array([
    ...fromBase64("MC4CAQAwBQYDK2VwBCIEIA"),
    ...fromBase64(keyOf(0).seed),
  ]);
  const signer = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", false, ["sign"]);
  const answer = { coreId: vectors.coreId, offerId: "1", offerFingerprint: "sha-256 AB:CD" };
  const message = new TextEncoder().encode(answerMessage({ ...answer, sdp }));
  const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", signer, message));
  const proof =
    provenBy === undefined
      ? {}
      : {
          keyProof: base64url(
            await keyProofOf(
              await linkAnswerKey(await linkRoot(provenBy)),
              fromBase64(keyOf(0).encoding),
              message,
            ),
          ),
        };
  return {
    answers: [
      {
        offerId: "1",
        sdp,
        signature: base64url(signature),
        publicKey: keyOf(0).encoding,
        ...proof,
      },
    ],
  };
}

/** The gate's parts, the discovery answering the offer with answered, each connection told to connected. */
function partsOf(answered: unknown, connected: KeptCore[]): GateParts {
  const located = { coreId: vectors.coreId, bootstrapToken: "a-bootstrap-token", iceServers: [] };
  const bodies: readonly (readonly [string, unknown])[] = [
    ["/locate", located],
    ["/offer", answered],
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
  return {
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
}

/** The link's start, with the key this origin pinned for its core: none, at first. */
function startPinning(fingerprint: string): Start {
  return { kind: "link", link, coreId: vectors.coreId, fingerprint };
}

/** What the gate says of a reach it refused for other than the network (the owner, 2026-12-21). */
const failed = "Something went wrong connecting to the server";

/** What the gate says of an answer whose key the link does not prove (the owner, 2026-12-21). */
const notTheLinks = "This link doesn't work";

describe("a discovery's gate reaching a link's core over WebRTC (D776 §11, §12)", () => {
  it("takes an answer whose key the link proves, and connects pinning that key", async () => {
    const connected: KeptCore[] = [];
    const parts = partsOf(await answerOf(oneFingerprint, link), connected);
    mounted = await mount(<DiscoveryGate start={startPinning("")} parts={parts} />);
    await settleUntil(() => connected.length > 0);
    expect(connected).toEqual([{ coreId: vectors.coreId, fingerprint: keyOf(0).fingerprint }]);
  });

  it("says the link doesn't work for an answer with no proof or another link's", async () => {
    for (const answered of [
      await answerOf(oneFingerprint, undefined),
      await answerOf(oneFingerprint, anotherLink),
    ]) {
      const connected: KeptCore[] = [];
      mounted = await mount(
        <DiscoveryGate start={startPinning("")} parts={partsOf(answered, connected)} />,
      );
      const page = mounted.container;
      await settleUntil(() => page.textContent.includes(notTheLinks));
      expect(page.textContent).toContain("Ask whoever sent it for a new one");
      expect(connected).toEqual([]);
      mounted.unmount();
      mounted = undefined;
    }
  });

  it("refuses an answer with other than one SHA-256 fingerprint", async () => {
    const twoFingerprints = `${oneFingerprint}a=fingerprint:sha-256 EF:02\r\n`;
    const noSha256 = "v=0\r\na=fingerprint:sha-1 EF:01\r\n";
    for (const answered of [
      await answerOf(twoFingerprints, link),
      await answerOf(noSha256, link),
    ]) {
      const connected: KeptCore[] = [];
      mounted = await mount(
        <DiscoveryGate start={startPinning("")} parts={partsOf(answered, connected)} />,
      );
      const page = mounted.container;
      await settleUntil(() => page.textContent.includes(failed));
      expect(connected).toEqual([]);
      mounted.unmount();
      mounted = undefined;
    }
  });

  it("never replaces a key it pinned with another the link proves, saying the link doesn't work", async () => {
    const connected: KeptCore[] = [];
    const parts = partsOf(await answerOf(oneFingerprint, link), connected);
    mounted = await mount(
      <DiscoveryGate start={startPinning(keyOf(1).fingerprint)} parts={parts} />,
    );
    const page = mounted.container;
    await settleUntil(() => page.textContent.includes(notTheLinks));
    expect(connected).toEqual([]);
  });
});
