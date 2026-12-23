// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { fromBase64, keyPins, type Located } from "@orpheum/sdk/discovery";
import { linkKinds } from "@orpheum/sdk/link";
import { realmKey, realmTag } from "@orpheum/sdk/realm";
import { targetOfHandOff, targetOfLink, targetOfRealm } from "./discovery-start.ts";

// The Ed25519 key of the seed 0x00…0x1f, as the sdk's realm tests have it.
const publicKey = "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg";
const fingerprint = "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";

/** A discovery answering each path by answers, 404 for any other, on a clock standing at 1 s. */
function discoveryAnswering(answers: Record<string, unknown>): {
  readonly clientApi: string;
  readonly fetch: typeof fetch;
  readonly nowMs: () => number;
} {
  return {
    clientApi: "https://discovery.example/client/v1",
    nowMs: () => 1000,
    fetch: (url) => {
      const address = url instanceof Request ? url.url : url.toString();
      const path = Object.keys(answers).find((each) => address.endsWith(each));
      return Promise.resolve(
        path === undefined
          ? new Response("{}", { status: 404 })
          : new Response(JSON.stringify(answers[path]), { status: 200 }),
      );
    },
  };
}

describe("a target holds its bootstrap token until where the discovery says it ends (D806)", () => {
  it("by a link, the end the locate answered", async () => {
    const located: Located = {
      coreId: "k7xq2",
      bootstrapToken: "a-token",
      bootstrapEndsAtMs: 31_000,
      iceServers: [],
      directUrls: [],
      lanUrls: [],
      families: { ipv6Urls: [], ipv4Urls: [], seenOver: undefined },
    };
    const target = await targetOfLink(
      discoveryAnswering({}),
      { origin: "https://k7xq2.zone.example", kind: linkKinds.together, secret: "a-secret" },
      { coreId: "k7xq2", pins: keyPins(), located },
    );
    expect(target.heldEndsAtMs).toBe(31_000);
  });

  it("by a realm sign-in, the end its answer gives, counted from when it was asked", async () => {
    const key = await realmKey("nas", "karl", "a password");
    const tag = await realmTag(key, "k7xq2", fromBase64(publicKey));
    const client = discoveryAnswering({
      "/realm": {
        coreId: "k7xq2",
        bootstrapToken: "a-token",
        bootstrapEndsInSeconds: 30,
        iceServers: [],
        paths: [],
        publicKey,
        tag,
      },
    });
    const { target } = await targetOfRealm(client, {
      realm: "nas",
      name: "karl",
      password: "a password",
    });
    expect(target.heldEndsAtMs).toBe(31_000);
  });

  it("by a hand-off, the end the paths asked by its token give", async () => {
    const client = discoveryAnswering({
      "/paths": { coreId: "k7xq2", iceServers: [], paths: [], bootstrapEndsInSeconds: 30 },
    });
    const target = await targetOfHandOff(
      client,
      { coreId: "k7xq2", fingerprint, realm: "nas" },
      { code: "a-code", bootstrapToken: "a-token", fingerprint, realm: "nas" },
    );
    expect(target.heldEndsAtMs).toBe(31_000);
  });
});
