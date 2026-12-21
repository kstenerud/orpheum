// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { KeptCore } from "@orpheum/sdk/core-target";
import { fromBase64 } from "@orpheum/sdk/discovery";
import { directProofOf, linkRoot, type Link } from "@orpheum/sdk/link";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import { afterEach, describe, expect, it } from "vitest";

import { isLoaderPathLost } from "./client-origin-run.ts";
import { DiscoveryGate } from "./discovery-gate.tsx";
import type { GateParts } from "./discovery-reach.ts";
import type { Start } from "./discovery-start.ts";
import { checkedClient } from "./loader-run-client.ts";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { clientPage, coreServing } from "./test-signed-core.ts";

/*
 * A link's core reached directly, at its own published name, proves its key by the link before the
 * loader takes its client (D776 §10); a link it finds no core by is told as D778 §3's one message.
 */

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The link, to a core this origin holds no key of yet (D776 §11). */
const link: Link = {
  origin: "https://k7xq2.clients.example",
  kind: "t",
  secret: "0123456789abcdefghjkmnpqrstvw",
};

const start: Start = { kind: "link", link, coreId: "k7xq2", fingerprint: "" };

/** The discovery, which finds the core by the link at its own published name, answering its health. */
function discoveryFinding(): typeof fetch {
  const located = {
    coreId: "k7xq2",
    bootstrapToken: "a-bootstrap-token",
    iceServers: [],
    paths: [{ kind: "ipv4", url: "https://v4.k7xq2.zone.example" }],
  };
  return (url) => {
    const address = url instanceof Request ? url.url : url.toString();
    if (address.startsWith("https://v4.k7xq2.zone.example/")) {
      return Promise.resolve(new Response("{}", { status: 200 }));
    }
    const path = address.replace("https://discovery.example/client/v1", "");
    return Promise.resolve(
      path === "/locate"
        ? Response.json(located)
        : new Response(null, { status: path === "/dead-end" ? 204 : 404 }),
    );
  };
}

/** served, answering POST /link-proof with proof of its key by the link, as answer makes it. */
function provingByLink(
  served: Awaited<ReturnType<typeof coreServing>>,
  answer: (proven: { coreId: string; publicKey: string; proof: string }) => Response,
): FetchRequest {
  return async (request) => {
    if (new URL(request.url).pathname !== "/api/v1/link-proof") {
      return await served.send(request);
    }
    const body = (await request.json()) as { nonce: string };
    const publicKey = served.manifestBody.publicKey;
    const proof = await directProofOf(await linkRoot(link), {
      coreId: "k7xq2",
      nonce: fromBase64(body.nonce),
      publicKey: fromBase64(publicKey),
    });
    return answer({ coreId: "k7xq2", publicKey, proof });
  };
}

/** The gate's parts at the link's client origin, each connection's client checked over send. */
function loaderParts(send: FetchRequest, ran: string[]): GateParts {
  return {
    client: { clientApi: "https://discovery.example/client/v1", fetch: discoveryFinding() },
    sessionOf: () => undefined,
    hasRealms: false,
    realmStorage: undefined,
    forgetCore: () => undefined,
    isPathLost: isLoaderPathLost,
    onConnected: async (core: KeptCore) => {
      const checked = await checkedClient({
        send,
        fingerprint: core.fingerprint,
        byLink: { link, coreId: core.coreId },
        refusedVersions: () => Promise.resolve([]),
        inertPage: document,
        mount: () => undefined,
        tellWorker: () => Promise.resolve(),
      });
      ran.push(checked.fingerprint);
    },
  };
}

describe("the loader's page at a link's core reached directly (D776 §10, D778 §3)", () => {
  it("runs the client under the key the core proves by the link", async () => {
    const served = await coreServing(clientPage);
    const ran: string[] = [];
    const send = provingByLink(served, (proven) => Response.json(proven));
    mounted = await mount(<DiscoveryGate start={start} parts={loaderParts(send, ran)} />);
    await settleUntil(() => ran.length > 0);
    expect(ran).toEqual([served.fingerprint]);
  });

  it("says the link doesn't work where the core finds none by its hash", async () => {
    const served = await coreServing(clientPage);
    const ran: string[] = [];
    const send = provingByLink(served, () => new Response("", { status: 404 }));
    mounted = await mount(<DiscoveryGate start={start} parts={loaderParts(send, ran)} />);
    const page = mounted.container;
    await settleUntil(() => page.textContent.includes("This link doesn't work"));
    expect(page.textContent).toContain("Ask whoever sent it for a new one");
    expect(ran).toEqual([]);
  });

  it("runs nothing where the core's proof is not the link's", async () => {
    const served = await coreServing(clientPage);
    const ran: string[] = [];
    const send = provingByLink(served, (proven) =>
      Response.json({
        ...proven,
        proof: proven.proof.replace(/^./, (c) => (c === "A" ? "B" : "A")),
      }),
    );
    mounted = await mount(<DiscoveryGate start={start} parts={loaderParts(send, ran)} />);
    const page = mounted.container;
    // Which of the gate's endings a proof not the link's reads as is the owner's to say: the page
    // ends, whichever it is, having run nothing.
    await settleUntil(
      () =>
        page.textContent.includes("This link doesn't work") ||
        page.textContent.includes("Can't reach the server from this network"),
    );
    expect(ran).toEqual([]);
    expect(page.textContent).not.toContain("Waiting for the network");
  });
});
