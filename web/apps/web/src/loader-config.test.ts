// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { linkLocateHash, linkRoot } from "@orpheum/sdk/link";
import { describe, expect, it } from "vitest";

import { clientOriginOf, coreIdOfOrigin, loaderConfigOf } from "./loader-config.ts";
import { bindOneOrigin, coreIdAt, keptCoreKey, locatedByLinkAt } from "./loader-one-origin.ts";

/** A page whose head holds meta elements of these names and contents. */
function pageWith(metas: Record<string, string>): Document {
  const page = document.implementation.createHTMLDocument("loader");
  for (const [name, content] of Object.entries(metas)) {
    const meta = page.createElement("meta");
    meta.name = name;
    meta.content = content;
    page.head.append(meta);
  }
  return page;
}

const discoveryPage = {
  "orpheum-discovery-client-api": "https://api.example/client/v1",
  "orpheum-client-origins": "https://{core}.client.example",
  "orpheum-loader-origin": "https://app.example",
};

describe("what a discovery's page tells its loader (D308)", () => {
  it("is the client API, the client origins' pattern and the loader's origin, all three or nothing", () => {
    expect(loaderConfigOf(pageWith(discoveryPage))).toEqual({
      clientApi: "https://api.example/client/v1",
      hasRealms: false,
      clientOrigins: "https://{core}.client.example",
      loaderOrigin: "https://app.example",
    });
    for (const missing of Object.keys(discoveryPage)) {
      const metas: Record<string, string> = { ...discoveryPage };
      Reflect.deleteProperty(metas, missing);
      expect(loaderConfigOf(pageWith(metas))).toBeUndefined();
    }
    // A pattern with the core's place twice is none.
    expect(
      loaderConfigOf(
        pageWith({ ...discoveryPage, "orpheum-client-origins": "https://{core}.{core}.example" }),
      ),
    ).toBeUndefined();
    // One origin is a household's own discovery's, of one core (D603)...
    expect(
      loaderConfigOf(
        pageWith({ ...discoveryPage, "orpheum-client-origins": "https://client.example" }),
      )?.clientOrigins,
    ).toBe("https://client.example");
    // ...never one with realms, many households', whose cores each need an origin of their own.
    expect(
      loaderConfigOf(
        pageWith({
          ...discoveryPage,
          "orpheum-client-origins": "https://client.example",
          "orpheum-discovery-realms": "true",
        }),
      ),
    ).toBeUndefined();
    // A discovery with accounts names where they are kept, which the sign-in links to.
    expect(
      loaderConfigOf(
        pageWith({ ...discoveryPage, "orpheum-account-origin": "https://account.example" }),
      )?.accountOrigin,
    ).toBe("https://account.example");
    // The core's own page names no discovery: no loader runs there.
    expect(loaderConfigOf(pageWith({}))).toBeUndefined();
  });

  it("reads a core's id from its client origin alone, and builds that origin from the id alone", () => {
    const pattern = "https://{core}-staging.client.example";
    expect(coreIdOfOrigin("https://k7xq2-staging.client.example", pattern)).toBe("k7xq2");
    for (const origin of [
      "https://app.example",
      "https://k7xq2.client.example",
      "https://evil.example/k7xq2-staging.client.example",
      "https://a.b-staging.client.example",
      "https://-staging.client.example",
    ]) {
      expect(coreIdOfOrigin(origin, pattern)).toBeUndefined();
    }
    expect(clientOriginOf("k7xq2", pattern)).toBe("https://k7xq2-staging.client.example");
    // Never a URL a link carries: an id that is not one sends the browser nowhere.
    for (const coreId of ["evil.example/", "a.b", "", "K7XQ2"]) {
      expect(clientOriginOf(coreId, pattern)).toBeUndefined();
    }
  });
});

describe("a household's own discovery's one client origin (D603)", () => {
  const one = "https://discovery.example";
  const fingerprint = "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";
  const kept = (coreId: string): string => JSON.stringify({ coreId, fingerprint, realm: "" });

  it("is the client origin of the core its link located, else of the core kept there, else of none", () => {
    localStorage.clear();
    const at = { origin: one, storage: localStorage };
    expect(coreIdAt(at, one)).toBeUndefined();
    expect(coreIdAt({ ...at, linked: "k7xq2" }, one)).toBe("k7xq2");
    localStorage.setItem(keptCoreKey, kept("m4pz9"));
    expect(coreIdAt(at, one)).toBe("m4pz9");
    expect(coreIdAt({ ...at, linked: "k7xq2" }, one)).toBe("k7xq2");
    // A located id that is none is not taken: the kept one is.
    expect(coreIdAt({ ...at, linked: "evil.example/" }, one)).toBe("m4pz9");
    // Another origin is no core's, and a kept id that is none is not taken.
    expect(coreIdAt({ ...at, origin: "https://other.example" }, one)).toBeUndefined();
    localStorage.setItem(keptCoreKey, kept("evil.example/"));
    expect(coreIdAt(at, one)).toBeUndefined();
    // A pattern's origin is still read from its name alone, whatever is kept or linked.
    localStorage.setItem(keptCoreKey, kept("m4pz9"));
    const pattern = "https://{core}.client.example";
    expect(coreIdAt({ ...at, origin: "https://k7xq2.client.example" }, pattern)).toBe("k7xq2");
    expect(coreIdAt(at, pattern)).toBeUndefined();
    expect(clientOriginOf("k7xq2", one)).toBe(one);
  });

  it("forgets the core it held before, and its credentials, once a link binds it to another", () => {
    localStorage.clear();
    localStorage.setItem(keptCoreKey, kept("m4pz9"));
    localStorage.setItem("orpheum.core.m4pz9.token", "the other's");
    localStorage.setItem("orpheum.core.k7xq2.token", "this one's");
    localStorage.setItem("orpheum.loader.households", "[]");
    bindOneOrigin(localStorage, one, "m4pz9");
    expect(localStorage.getItem("orpheum.core.m4pz9.token")).toBe("the other's");
    // A pattern's origins are bound by their names: nothing is forgotten there.
    bindOneOrigin(localStorage, "https://{core}.client.example", "k7xq2");
    expect(localStorage.getItem(keptCoreKey)).not.toBeNull();
    bindOneOrigin(localStorage, one, "k7xq2");
    expect(localStorage.getItem(keptCoreKey)).toBeNull();
    expect(localStorage.getItem("orpheum.core.m4pz9.token")).toBeNull();
    expect(localStorage.getItem("orpheum.core.k7xq2.token")).toBe("this one's");
    expect(localStorage.getItem("orpheum.loader.households")).toBe("[]");
  });
});

describe("a link opened at the one client origin, its core found by the link alone (D776 §9)", () => {
  const one = "https://discovery.example";
  const secret = "0123456789abcdefghjkmnpqrstvw";
  const located = {
    coreId: "k7xq2",
    bootstrapToken: "a-bootstrap-token",
    iceServers: [],
    paths: [{ kind: "ipv4", url: "https://v4.k7xq2.zone.example" }],
  };

  /** A discovery answering each locate with answer, each body it is asked kept in asked. */
  function discovery(asked: unknown[], answer: () => Response = () => Response.json(located)) {
    return {
      clientApi: "https://api.example/client/v1",
      fetch: (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        asked.push(typeof init?.body === "string" ? JSON.parse(init.body) : init?.body);
        return Promise.resolve(answer());
      },
    };
  }

  it("locates by the link's hash, read in either case, and by no core's id", async () => {
    const hash = await linkLocateHash(await linkRoot({ origin: one, secret }));
    const asked: unknown[] = [];
    const client = discovery(asked);
    for (const hashOf of [`#${secret}`, `#${secret.toUpperCase()}`]) {
      const location = { origin: one, pathname: "/t", hash: hashOf };
      expect(await locatedByLinkAt(location, { clientOrigins: one, client })).toMatchObject({
        coreId: "k7xq2",
      });
    }
    expect(asked).toEqual([{ hash }, { hash }]);
  });

  it("asks nothing for an address of another form, at a core's own origin or at another origin", async () => {
    const asked: unknown[] = [];
    const client = discovery(asked);
    const found = await Promise.all([
      locatedByLinkAt({ origin: one, pathname: "/", hash: "" }, { clientOrigins: one, client }),
      locatedByLinkAt(
        { origin: one, pathname: "/t", hash: "#too-short" },
        { clientOrigins: one, client },
      ),
      locatedByLinkAt(
        { origin: one, pathname: "/x", hash: `#${secret}` },
        { clientOrigins: one, client },
      ),
      locatedByLinkAt(
        { origin: "https://k7xq2.client.example", pathname: "/t", hash: `#${secret}` },
        { clientOrigins: "https://{core}.client.example", client },
      ),
      locatedByLinkAt(
        { origin: "https://elsewhere.example", pathname: "/t", hash: `#${secret}` },
        { clientOrigins: one, client },
      ),
    ]);
    expect(found).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(asked).toEqual([]);
  });

  it("finds nothing where the discovery finds no core by the link", async () => {
    const asked: unknown[] = [];
    const client = discovery(asked, () => new Response(null, { status: 404 }));
    const location = { origin: one, pathname: "/t", hash: `#${secret}` };
    expect(await locatedByLinkAt(location, { clientOrigins: one, client })).toBeUndefined();
    expect(asked).toHaveLength(1);
  });
});
