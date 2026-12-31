// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { verifyClientManifest } from "./client-manifest.ts";
import { fingerprintOf, hasOneSha256Fingerprint } from "./sdp-fingerprint.ts";

import {
  answerMessage,
  base64url,
  discoverySignaller,
  fromBase64,
  keyFingerprint,
  keyPins,
  keyProofOf,
  locate,
  locatorHash,
  offerProof,
  sessionOfferKey,
  verifyAnswer,
  guestGrantOfferKey,
  handOffOfferKey,
  isCoreOffline,
  isKeyRefused,
  KeyRefused,
  locatedOf,
  NotFound,
  OfferNotFound,
  discoveryAnswerMs,
  DiscoveryUnanswered,
  postToDiscovery,
  type Proving,
} from "./discovery.ts";
import { discoveryWaitMs, refusedClientVersions } from "./client-floor.ts";
import { isRefusedForGood, isUnreached } from "./rtc-reopen.ts";

// Vectors the Go code made: discovery/proof, with an Ed25519 key from the seed 0x00…0x1f, so the
// client and the core derive each value alike. offerKey is a link's offer key, an offer's proof's
// key as any other; link.test.ts holds D776's vectors of the link's derivations.
const vectors = {
  offerKey: "q-y6-NDmglfskpF1-CWJh_z-6IJCiusrrl4Bq0Ir0js",
  locatorHash: "3kubJAv9R5BgDSLi_nCmmy9qLM4u4LxEfI5sYSu9CU0",
  sessionOfferKey: "4zFuK6_rthA6NBjod4wK3JYNQCE6A6fn9PzTQm7YB78",
  offerProof: "y69uw60UMMyrcCgc4DuIB5TgNJTYeQhFvq_p67KD6s8",
  publicKey: "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg",
  fingerprint: "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw",
  answerSignature:
    "zPjLjCmzDvVqHdAZSpOC8WniJI6O_7YspYaS3m4jADbYVFqR7XuBosDQ7V5iD9XEtR-e9abWmBjGPJqid-ofAQ",
  // proof's clientManifestVector, over the manifest {"files":[]}, handOffOfferKeyVector and
  // guestGrantOfferKeyVector.
  clientManifestSignature:
    "UoKlrdFrAoHSyIoY1izKxSjrqGmsqj7KVvSJQWAvuhtvCYzkVwJaI_cag2Lrv9Q3h7gt7rF87XmmPLcmSaPeDQ",
  handOffOfferKey: "4kr2Om59JFSPErbW1mQ4dnJuRTQiDyeFHb7U_kPBfxI",
  guestGrantOfferKey: "Sp_nzXoDtDoRH33p4TcO25G-fMNNjngNGfcDbvoIVzY",
};
const linkKey = fromBase64(vectors.offerKey);
const answer = {
  coreId: "k7xq2",
  offerId: "1",
  offerFingerprint: "sha-256 AB:CD",
  sdp: "v=0\r\na=fingerprint:sha-256 99:88\r\n",
};

describe("the discovery's derivations, as the Go code makes them", () => {
  it("hashes a locator and a token, and proves an offer, byte for byte", async () => {
    expect(await locatorHash("a-locator")).toBe(vectors.locatorHash);
    expect(base64url(await sessionOfferKey("a token"))).toBe(vectors.sessionOfferKey);
    expect(await offerProof(linkKey, "sha-256 AB:CD")).toBe(vectors.offerProof);
  });

  it("checks the core's answer by a key whose fingerprint the client holds, and nothing else", async () => {
    const publicKey = fromBase64(vectors.publicKey);
    const signature = fromBase64(vectors.answerSignature);
    expect(await keyFingerprint(publicKey)).toBe(vectors.fingerprint);
    expect(answerMessage(answer)).toBe(
      "orpheum-discovery-v1:answer\nk7xq2\n1\nsha-256 AB:CD\nv=0\r\na=fingerprint:sha-256 99:88\r\n",
    );
    const checked = { publicKey, fingerprint: vectors.fingerprint, answer, signature };
    expect(await verifyAnswer(checked)).toBe(true);
    expect(await verifyAnswer({ ...checked, answer: { ...answer, sdp: "v=1" } })).toBe(false);
    expect(await verifyAnswer({ ...checked, fingerprint: "another-fingerprint" })).toBe(false);
  });

  describe("in a browser whose WebCrypto has no Ed25519, as a Chromecast's Chrome 90 (the owner, 2026-11-12)", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("still checks the core's answer, and still refuses one it did not sign", async () => {
      const importKey = crypto.subtle.importKey.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, "importKey").mockImplementation(
        async (...importArguments: Parameters<SubtleCrypto["importKey"]>) => {
          const [, , algorithm] = importArguments;
          const name = typeof algorithm === "string" ? algorithm : algorithm.name;
          if (name === "Ed25519") {
            throw new DOMException("Unrecognized name.", "NotSupportedError");
          }
          return await importKey(...importArguments);
        },
      );
      const checked = {
        publicKey: fromBase64(vectors.publicKey),
        fingerprint: vectors.fingerprint,
        answer,
        signature: fromBase64(vectors.answerSignature),
      };
      expect(await verifyAnswer(checked)).toBe(true);
      expect(await verifyAnswer({ ...checked, answer: { ...answer, sdp: "v=1" } })).toBe(false);
      expect(await verifyAnswer({ ...checked, signature: new Uint8Array(3) })).toBe(false);
    });
  });

  it("checks the core's client manifest by a key whose fingerprint the client holds, and derives a hand-off's offer key (D308)", async () => {
    const publicKey = fromBase64(vectors.publicKey);
    const manifest = new TextEncoder().encode('{"files":[]}');
    const checked = {
      publicKey,
      fingerprint: vectors.fingerprint,
      manifest,
      signature: fromBase64(vectors.clientManifestSignature),
    };
    expect(await verifyClientManifest(checked)).toBe(true);
    expect(
      await verifyClientManifest({
        ...checked,
        manifest: new TextEncoder().encode('{"files":[1]}'),
      }),
    ).toBe(false);
    expect(await verifyClientManifest({ ...checked, fingerprint: "another-fingerprint" })).toBe(
      false,
    );
    expect(base64url(await handOffOfferKey("a hand-off code"))).toBe(vectors.handOffOfferKey);
  });

  it("derives a guest grant's offer key as the core does, no session's nor hand-off's (D465)", async () => {
    const key = base64url(await guestGrantOfferKey("a guest grant"));
    expect(key).toBe(vectors.guestGrantOfferKey);
    expect(key).not.toBe(base64url(await sessionOfferKey("a guest grant")));
    expect(key).not.toBe(base64url(await handOffOfferKey("a guest grant")));
  });

  it("reads an SDP's fingerprint, and tells one SHA-256 fingerprint from none, two or another hash's", () => {
    expect(fingerprintOf("v=0\r\na=fingerprint:sha-256 AB:CD\r\n")).toBe("sha-256 AB:CD");
    expect(hasOneSha256Fingerprint("v=0\r\na=fingerprint:sha-256 AB:CD\r\n")).toBe(true);
    expect(hasOneSha256Fingerprint("v=0\na=fingerprint:SHA-256 AB:CD\n")).toBe(true);
    for (const sdp of [
      "v=0\r\n",
      "v=0\r\na=fingerprint:sha-1 AB:CD\r\n",
      "v=0\r\na=fingerprint:sha-256 AB:CD\r\na=fingerprint:sha-256 EF:01\r\n",
      "v=0\r\na=fingerprint:sha-256 AB:CD\r\na=fingerprint:sha-1 EF:01\r\n",
    ]) {
      expect(hasOneSha256Fingerprint(sdp)).toBe(false);
    }
  });

  it("pins a core's key on first contact and never replaces it", () => {
    const pins = keyPins();
    expect(pins.of("k7xq2")).toBe("");
    pins.pin("k7xq2", "");
    expect(pins.of("k7xq2")).toBe("");
    pins.pin("k7xq2", "first");
    pins.pin("k7xq2", "second");
    expect(pins.of("k7xq2")).toBe("first");
    expect(pins.of("m3dz9")).toBe("");
    const kept = keyPins({ coreId: "k7xq2", fingerprint: "kept" });
    kept.pin("k7xq2", "another");
    expect(kept.of("k7xq2")).toBe("kept");
    expect(keyPins({ coreId: "k7xq2", fingerprint: "" }).of("k7xq2")).toBe("");
  });
});

describe("a signaller through a discovery", () => {
  const offer = { type: "offer" as const, sdp: "v=0\r\na=fingerprint:sha-256 AB:CD\r\n" };
  const answering =
    (answered: Record<string, unknown>, heard: unknown[] = []): typeof fetch =>
    (_url, init) => {
      heard.push(JSON.parse(typeof init?.body === "string" ? init.body : "null"));
      return Promise.resolve(
        new Response(JSON.stringify({ answers: [answered] }), { status: 200 }),
      );
    };
  const signalling = (post: typeof fetch) =>
    Promise.resolve(
      discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        fetch: post,
      }),
    );

  it("sends the offer with its proof and takes the core's signed answer", async () => {
    const heard: unknown[] = [];
    const signaller = await signalling(
      answering(
        {
          offerId: "1",
          sdp: answer.sdp,
          signature: vectors.answerSignature,
          publicKey: vectors.publicKey,
        },
        heard,
      ),
    );
    await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
    expect(heard).toEqual([
      { bootstrapToken: "a-token", offers: [{ sdp: offer.sdp, proof: vectors.offerProof }] },
    ]);
  });

  it("sends only the candidates a core outside the client's network could use", async () => {
    const heard: unknown[] = [];
    const signaller = await signalling(answering({ offerId: "1", refusal: "a test's" }, heard));
    const withLocal = {
      type: "offer" as const,
      sdp: `${offer.sdp}a=candidate:1 1 udp 2122260223 192.168.1.20 50000 typ host\r\n`,
    };
    await expect(signaller(withLocal)).rejects.toThrow("a test's");
    expect(heard).toEqual([
      { bootstrapToken: "a-token", offers: [{ sdp: offer.sdp, proof: vectors.offerProof }] },
    ]);
  });

  it("proves a later offer with what the device holds by then, not the spent link", async () => {
    const heard: unknown[] = [];
    const post = answering({ offerId: "1", refusal: "a test's" }, heard);
    const later = await sessionOfferKey("a membership credential");
    const signaller = discoverySignaller({
      clientApi: "https://discovery.example/client/v1",
      coreId: "k7xq2",
      fingerprint: vectors.fingerprint,
      held: { bootstrapToken: "a-token" },
      key: linkKey,
      latest: () => Promise.resolve({ held: { locator: "a-locator" }, key: later }),
      fetch: post,
    });
    await expect(signaller(offer)).rejects.toThrow("a test's");
    expect(heard).toEqual([
      {
        locator: "a-locator",
        offers: [{ sdp: offer.sdp, proof: await offerProof(later, "sha-256 AB:CD") }],
      },
    ]);
  });

  // The owner's Firefox, signed in and then a Watch Together guest by the host's link, through
  // staging's discovery: every offer after the join was refused under the spent link's key, for good
  // (2026-10-29).
  describe("an offer the core refuses as unproven", () => {
    const refusal = "the core refused the offer: the offer's proof does not hold";
    const signed = {
      offerId: "1",
      sdp: answer.sdp,
      signature: vectors.answerSignature,
      publicKey: vectors.publicKey,
    };
    /** A discovery that refuses every offer proven by refused, and answers the rest. */
    const refusingUnder =
      (refused: string, heard: unknown[]): typeof fetch =>
      (_url, init) => {
        const body: unknown = JSON.parse(typeof init?.body === "string" ? init.body : "null");
        heard.push(body);
        const offers: unknown = Reflect.get(body as object, "offers");
        const proof: unknown = Array.isArray(offers)
          ? Reflect.get(offers[0] as object, "proof")
          : "";
        const answered = proof === refused ? { offerId: "1", refusal } : signed;
        return Promise.resolve(new Response(JSON.stringify({ answers: [answered] })));
      };

    it("is sent once more under what the device holds now, which proves the offers after", async () => {
      const session = await sessionOfferKey("a session token");
      const heard: unknown[] = [];
      let fallbacks = 0;
      const signaller = discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        fallback: () => {
          fallbacks += 1;
          return Promise.resolve({ held: { locator: "a-locator" }, key: session });
        },
        fetch: refusingUnder(await offerProof(linkKey, "sha-256 AB:CD"), heard),
      });
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      const sessionProof = await offerProof(session, "sha-256 AB:CD");
      expect(heard).toEqual([
        { bootstrapToken: "a-token", offers: [{ sdp: offer.sdp, proof: vectors.offerProof }] },
        { locator: "a-locator", offers: [{ sdp: offer.sdp, proof: sessionProof }] },
        // The next offer goes under what was answered, the spent link's key tried no more.
        { locator: "a-locator", offers: [{ sdp: offer.sdp, proof: sessionProof }] },
      ]);
      expect(fallbacks).toBe(1);
    });

    it("is the device's key refused once what it holds now is refused too, asked for once", async () => {
      const heard: unknown[] = [];
      let fallbacks = 0;
      const signaller = discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        fallback: async () => {
          fallbacks += 1;
          return { held: { locator: "a-locator" }, key: await sessionOfferKey("a revoked one") };
        },
        // Every offer refused, whatever proves it.
        fetch: (_url, init) => {
          heard.push(init?.body);
          return Promise.resolve(
            new Response(JSON.stringify({ answers: [{ offerId: "1", refusal }] })),
          );
        },
      });
      const problem: unknown = await signaller(offer).catch((caught: unknown) => caught);
      expect(problem).toBeInstanceOf(KeyRefused);
      expect(heard).toHaveLength(2);
      expect(fallbacks).toBe(1);
      // Nothing else held: the one refusal is the answer.
      const alone = discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        fallback: () => Promise.resolve({ held: { bootstrapToken: "a-token" }, key: linkKey }),
        fetch: (_url, init) => {
          heard.push(init?.body);
          return Promise.resolve(
            new Response(JSON.stringify({ answers: [{ offerId: "1", refusal }] })),
          );
        },
      });
      await expect(alone(offer)).rejects.toBeInstanceOf(KeyRefused);
      expect(heard).toHaveLength(3);
    });
  });

  // The owner's Android phone, signed in, through staging's discovery: every offer went under the
  // page's ended bootstrap token, answered 404, and was tried again for good while the Watch
  // Together link's request spun (2026-12-23).
  describe("an offer by whose proof the discovery finds no core", () => {
    const signed = {
      offerId: "1",
      sdp: answer.sdp,
      signature: vectors.answerSignature,
      publicKey: vectors.publicKey,
    };
    /** A discovery that finds no core by a bootstrap token, as once it ended, and answers the rest. */
    const notFindingTokens =
      (heard: unknown[]): typeof fetch =>
      (_url, init) => {
        const body: unknown = JSON.parse(typeof init?.body === "string" ? init.body : "null");
        heard.push(body);
        return Promise.resolve(
          Reflect.has(body as object, "bootstrapToken")
            ? new Response("not found", { status: 404 })
            : new Response(JSON.stringify({ answers: [signed] })),
        );
      };

    it("is sent once more under what the device holds now, which proves the offers after", async () => {
      const session = await sessionOfferKey("a session token");
      const heard: unknown[] = [];
      const signaller = discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "an-ended-token" },
        key: linkKey,
        fallback: () => Promise.resolve({ held: { locator: "a-locator" }, key: session }),
        fetch: notFindingTokens(heard),
      });
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      const sessionProof = await offerProof(session, "sha-256 AB:CD");
      expect(heard).toEqual([
        {
          bootstrapToken: "an-ended-token",
          offers: [{ sdp: offer.sdp, proof: vectors.offerProof }],
        },
        { locator: "a-locator", offers: [{ sdp: offer.sdp, proof: sessionProof }] },
        { locator: "a-locator", offers: [{ sdp: offer.sdp, proof: sessionProof }] },
      ]);
    });

    it("is refused for good once nothing else the device holds finds one", async () => {
      const heard: unknown[] = [];
      const alone = discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "an-ended-token" },
        key: linkKey,
        fetch: notFindingTokens(heard),
      });
      const problem: unknown = await alone(offer).catch((caught: unknown) => caught);
      expect(problem).toBeInstanceOf(OfferNotFound);
      expect(isRefusedForGood(problem)).toBe(true);
      expect(heard).toHaveLength(1);
    });
  });

  // The owner's Android phone, woken after its link's five minutes, sent its offers under the ended
  // token until refused (staging, 2026-12-23); the page now stops at the end the discovery said.
  describe("a bootstrap token past the end the discovery said it has (D806 §3)", () => {
    const signed = {
      offerId: "1",
      sdp: answer.sdp,
      signature: vectors.answerSignature,
      publicKey: vectors.publicKey,
    };
    /** A signaller under a token that ends at 1000 on a clock at now, holding fallback besides. */
    const endingAt1000 = (
      now: number,
      heard: unknown[],
      fallback?: () => Promise<Proving | undefined>,
    ) =>
      discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: vectors.fingerprint,
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        heldEndsAtMs: 1000,
        nowMs: () => now,
        fallback,
        fetch: answering(signed, heard),
      });

    it("is still sent under the token before its end", async () => {
      const heard: unknown[] = [];
      await expect(endingAt1000(999, heard)(offer)).resolves.toEqual({
        type: "answer",
        sdp: answer.sdp,
      });
      expect(heard).toEqual([
        { bootstrapToken: "a-token", offers: [{ sdp: offer.sdp, proof: vectors.offerProof }] },
      ]);
    });

    it("is sent under what else the device holds from its end, none under the token first", async () => {
      const session = await sessionOfferKey("a session token");
      const heard: unknown[] = [];
      const signaller = endingAt1000(1000, heard, () =>
        Promise.resolve({ held: { locator: "a-locator" }, key: session }),
      );
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      expect(heard).toEqual([
        {
          locator: "a-locator",
          offers: [{ sdp: offer.sdp, proof: await offerProof(session, "sha-256 AB:CD") }],
        },
      ]);
    });

    it("is refused for good from its end, sending nothing, where the device holds nothing else", async () => {
      const heard: unknown[] = [];
      const problem: unknown = await endingAt1000(
        1000,
        heard,
      )(offer).catch((caught: unknown) => caught);
      expect(problem).toBeInstanceOf(OfferNotFound);
      expect(isRefusedForGood(problem)).toBe(true);
      expect(heard).toEqual([]);
    });
  });

  it("refuses an answer the core did not sign, or signed with a key its link does not name", async () => {
    const forged = await signalling(
      answering({
        offerId: "1",
        sdp: "v=0 the discovery's own",
        signature: vectors.answerSignature,
        publicKey: vectors.publicKey,
      }),
    );
    await expect(forged(offer)).rejects.toThrow("not the server's own");
    const refused = await signalling(
      answering({ offerId: "1", refusal: "the offer's proof does not hold" }),
    );
    await expect(refused(offer)).rejects.toThrow("proof does not hold");
  });

  // D776 §4, §11, §12: a link carries no fingerprint, and the answer to its offer proves the key.
  describe("by a link", () => {
    const answerKey = fromBase64(vectors.sessionOfferKey);
    /** The Ed25519 key the vectors' public key is, from the seed 0x00…0x1f. */
    const seeded = crypto.subtle.importKey(
      "pkcs8",
      new Uint8Array([
        ...[0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22],
        ...[0x04, 0x20],
        ...Array.from({ length: 32 }, (_, index) => index),
      ]),
      "Ed25519",
      false,
      ["sign"],
    );
    /** The core's answer of sdp, signed by its key, with the link's proof of that key under under. */
    const signedWith = async (sdp: string, under = answerKey): Promise<Record<string, unknown>> => {
      const message = new TextEncoder().encode(answerMessage({ ...answer, sdp }));
      const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", await seeded, message));
      const publicKey = fromBase64(vectors.publicKey);
      return {
        offerId: "1",
        sdp,
        signature: base64url(signature),
        publicKey: vectors.publicKey,
        keyProof: base64url(await keyProofOf(under, publicKey, message)),
      };
    };
    it("refuses an answer of two DTLS fingerprints by a fingerprint the client holds too, not by a link alone (D776 §12)", async () => {
      const one = "v=0\r\na=fingerprint:sha-256 99:88\r\n";
      const two = `${one}a=fingerprint:sha-256 77:66\r\n`;
      const taken = await signalling(answering(await signedWith(one)));
      await expect(taken(offer)).resolves.toEqual({ type: "answer", sdp: one });
      const refused = await signalling(answering(await signedWith(two)));
      await expect(refused(offer)).rejects.toThrow("not the server's own");
    });

    const byLink = (answered: Record<string, unknown>, pins = keyPins()) => ({
      pins,
      signaller: discoverySignaller({
        clientApi: "https://discovery.example/client/v1",
        coreId: "k7xq2",
        fingerprint: "",
        byLink: { answerKey, pins },
        held: { bootstrapToken: "a-token" },
        key: linkKey,
        fetch: answering(answered),
      }),
    });

    it("takes the answer whose key the link proves, and pins that key on first contact", async () => {
      const { pins, signaller } = byLink(await signedWith(answer.sdp));
      await expect(signaller(offer)).resolves.toEqual({ type: "answer", sdp: answer.sdp });
      expect(pins.of("k7xq2")).toBe(vectors.fingerprint);
    });

    it("tells an answer whose key the link does not prove, or proves under another link, as not found", async () => {
      // An answer with no keyProof: JSON leaves out a field that is undefined.
      const unproven = { ...(await signedWith(answer.sdp)), keyProof: undefined };
      for (const answered of [unproven, await signedWith(answer.sdp, linkKey)]) {
        const { pins, signaller } = byLink(answered);
        await expect(signaller(offer)).rejects.toBeInstanceOf(NotFound);
        expect(pins.of("k7xq2")).toBe("");
      }
    });

    it("refuses an answer of two fingerprints, or of no SHA-256 one, though signed and proven", async () => {
      for (const sdp of [
        `${answer.sdp}a=fingerprint:sha-256 77:66\r\n`,
        "v=0\r\na=fingerprint:sha-1 99:88\r\n",
      ]) {
        const { signaller } = byLink(await signedWith(sdp));
        await expect(signaller(offer)).rejects.toThrow("not the server's own");
      }
    });

    it("tells a proven key other than the one pinned as not found, and keeps the pin", async () => {
      const pins = keyPins({ coreId: "k7xq2", fingerprint: "another-fingerprint" });
      const { signaller } = byLink(await signedWith(answer.sdp), pins);
      await expect(signaller(offer)).rejects.toBeInstanceOf(NotFound);
      expect(pins.of("k7xq2")).toBe("another-fingerprint");
    });
  });

  it("locates a core by a link's hash alone, naming no core (D778 §2)", async () => {
    const heard: unknown[] = [];
    const post: typeof fetch = (_url, init) => {
      heard.push(JSON.parse(typeof init?.body === "string" ? init.body : "null"));
      return Promise.resolve(Response.json({ coreId: "k7xq2" }));
    };
    const client = { clientApi: "https://discovery.example/client/v1", fetch: post };
    await locate(client, "a-hash");
    expect(heard).toEqual([{ hash: "a-hash" }]);
  });

  it("tells a core that refused the device's key from a network that failed, its reason kept (the owner's Fire TV, 2026-10-28)", async () => {
    // As connectd and discovery/single pass the core's refusal on: ErrRefused, then the core's reason.
    const refusal = "the core refused the offer: the offer's proof does not hold";
    const refused = await signalling(answering({ offerId: "1", refusal }));
    const problem: unknown = await refused(offer).catch((caught: unknown) => caught);
    expect(problem).toBeInstanceOf(KeyRefused);
    expect(isKeyRefused(new AggregateError([new Error("a name", { cause: problem })]))).toBe(true);
    expect(isCoreOffline(problem)).toBe(false);
    expect(problem instanceof Error ? problem.message : "").toContain(refusal);
    // Any other refusal is no key refused.
    const busy = await signalling(
      answering({
        offerId: "1",
        refusal: "the core refused the offer: the core refused the offer",
      }),
    );
    expect(isKeyRefused(await busy(offer).catch((caught: unknown) => caught))).toBe(false);
  });

  it("names the discovery's own reason for an offer it refused, on one line and no longer than 200 characters", async () => {
    const refusing = (body: string) =>
      signalling(() => Promise.resolve(new Response(body, { status: 400 })));
    const said = async (body: string): Promise<string> => {
      const problem: unknown = await (
        await refusing(body)
      )(offer).catch((caught: unknown) => caught);
      return problem instanceof Error ? problem.message : "";
    };
    await expect(said("the offer is refused: 12 candidates; at most 10\n")).resolves.toBe(
      "the discovery answered 400: the offer is refused: 12 candidates; at most 10",
    );
    await expect(said("")).resolves.toBe("the discovery answered 400");
    await expect(said("x".repeat(500))).resolves.toHaveLength(
      "the discovery answered 400: ".length + 200,
    );
  });

  it("fails an offer whose post reached no server as Unreached, and an aborted one as its abort", async () => {
    const noNetwork = await signalling(() =>
      Promise.reject(new TypeError("NetworkError when attempting to fetch resource.")),
    );
    const problem: unknown = await noNetwork(offer).catch((caught: unknown) => caught);
    expect(isUnreached(problem)).toBe(true);
    expect(isKeyRefused(problem)).toBe(false);
    const aborted = await signalling(() =>
      Promise.reject(new DOMException("The operation was aborted.", "AbortError")),
    );
    expect(isUnreached(await aborted(offer).catch((caught: unknown) => caught))).toBe(false);
    // A post that reached the discovery, which answered badly, reached a server.
    const bad = await signalling(() => Promise.resolve(new Response("", { status: 502 })));
    expect(isUnreached(await bad(offer).catch((caught: unknown) => caught))).toBe(false);
  });
});

describe("the paths a discovery's answer names", () => {
  it("are its direct names in its order, the LAN's told apart, and nothing it does not know or another core's", () => {
    const located = locatedOf({
      coreId: "k7xq2",
      paths: [
        { kind: "lan", url: "https://192-168-1-2.k7xq2.zone.example:8443" },
        { kind: "ipv6", url: "https://2a00-1.k7xq2.zone.example" },
        { kind: "webrtc", offer: "/cores/k7xq2/offer" },
        { kind: "lan", url: "http://plain.example" },
        // Another core's name, and a host under no core's: never a path to this one (H1).
        { kind: "ipv4", url: "https://v4.m3dz9.zone.example" },
        { kind: "ipv4", url: "https://k7xq2.example" },
      ],
    });
    expect(located.directUrls).toEqual([
      "https://192-168-1-2.k7xq2.zone.example:8443",
      "https://2a00-1.k7xq2.zone.example",
    ]);
    expect(located.lanUrls).toEqual(["https://192-168-1-2.k7xq2.zone.example:8443"]);
  });

  it("end its bootstrap token the seconds it says after the asking, and never where it says none (D806 §2)", () => {
    expect(
      locatedOf({ coreId: "k7xq2", bootstrapEndsInSeconds: 300 }, 1500).bootstrapEndsAtMs,
    ).toBe(301_500);
    expect(locatedOf({ coreId: "k7xq2" }, 1500).bootstrapEndsAtMs).toBeUndefined();
    expect(
      locatedOf({ coreId: "k7xq2", bootstrapEndsInSeconds: "300" }, 1500).bootstrapEndsAtMs,
    ).toBeUndefined();
  });

  it("name the discovery's IPv6 probe when it is an HTTPS URL, and none otherwise (D398 §7)", () => {
    const probing = locatedOf({ coreId: "k7xq2", ipv6Probe: "https://v6probe.zone.example/" });
    expect(probing.ipv6Probe).toBe("https://v6probe.zone.example/");
    expect(locatedOf({ coreId: "k7xq2" }).ipv6Probe).toBeUndefined();
    expect(
      locatedOf({ coreId: "k7xq2", ipv6Probe: "http://v6probe.zone.example/" }).ipv6Probe,
    ).toBeUndefined();
    expect(locatedOf({ coreId: "k7xq2", ipv6Probe: 6 }).ipv6Probe).toBeUndefined();
  });
});

describe("the discovery's client floor (D486)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const floor = (): Response => Response.json({ refusedVersions: ["0.3.1", 7] });

  it("reads the versions the discovery refuses, and none where it answers none", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    expect(
      await refusedClientVersions({ clientApi: "/api", fetch: () => Promise.resolve(floor()) }),
    ).toEqual(["0.3.1"]);
    for (const answer of [new Response(null, { status: 404 }), Response.json({})]) {
      expect(
        await refusedClientVersions({ clientApi: "/api", fetch: () => Promise.resolve(answer) }),
      ).toEqual([]);
    }
    const offline = (): Promise<Response> => Promise.reject(new Error("offline"));
    expect(await refusedClientVersions({ clientApi: "/api", fetch: offline })).toEqual([]);
  });

  it("takes a discovery that has not answered within discoveryWaitMs as not reached, and gives its ask up", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let signal: AbortSignal | undefined;
    const late = (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      signal = init?.signal ?? undefined;
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(floor());
        }, discoveryWaitMs * 2);
      });
    };
    let refused: readonly string[] | undefined;
    void refusedClientVersions({ clientApi: "/api", fetch: late }).then((versions) => {
      refused = versions;
    });

    await vi.advanceTimersByTimeAsync(discoveryWaitMs - 1);
    expect(refused).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(refused).toEqual([]);
    expect(signal?.aborted).toBe(true);
  });

  it("waits out a slow discovery that answers within discoveryWaitMs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slow = (): Promise<Response> =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve(floor());
        }, discoveryWaitMs - 100);
      });
    const refused = refusedClientVersions({ clientApi: "/api", fetch: slow });
    await vi.advanceTimersByTimeAsync(discoveryWaitMs);
    expect(await refused).toEqual(["0.3.1"]);
  });
});

describe("a call to the discovery's client API (D551)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ends a request never answered, its abort unheard too, after discoveryAnswerMs as DiscoveryUnanswered", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // As uBlock Origin on Firefox for Android held it (2026-11-25): no answer, no failure, ever.
    let signal: AbortSignal | undefined;
    const held = (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    };
    let ended: unknown;
    void postToDiscovery({ clientApi: "/api", path: "/locate", body: {}, fetch: held }).catch(
      (problem: unknown) => {
        ended = problem;
      },
    );

    await vi.advanceTimersByTimeAsync(discoveryAnswerMs - 1);
    expect(ended).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toBeInstanceOf(DiscoveryUnanswered);
    expect(String(ended)).toContain("did not answer within 15 s");
    expect(signal?.aborted).toBe(true);
  });

  it("takes an answer that comes within discoveryAnswerMs, and gives nothing up after it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let signal: AbortSignal | undefined;
    const slow = (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      signal = init?.signal ?? undefined;
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(Response.json({ coreId: "k7xq2" }));
        }, discoveryAnswerMs - 100);
      });
    };
    const answered = postToDiscovery({ clientApi: "/api", path: "/locate", body: {}, fetch: slow });
    await vi.advanceTimersByTimeAsync(discoveryAnswerMs - 100);
    expect(await answered).toEqual({ coreId: "k7xq2" });
    await vi.advanceTimersByTimeAsync(discoveryAnswerMs);
    expect(signal?.aborted).toBe(false);
  });
});
