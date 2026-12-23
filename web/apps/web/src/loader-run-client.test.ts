// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { compatPath } from "@orpheum/sdk/compat";
import { fromBase64, NotFound, type KeyFollowing } from "@orpheum/sdk/discovery";
import { directProofOf, linkLocateHash, linkRoot, type Link } from "@orpheum/sdk/link";
import { forgetSteps, stepsSoFar } from "@orpheum/sdk/steps";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import { describe, expect, it } from "vitest";

import type { ClientFilesMessage } from "./client-files.ts";
import type { OrpheumLoader } from "./loader-interface.ts";
import {
  checkedClient,
  ClientRefused,
  mountClient,
  type ClientPart,
  type RunParts,
} from "./loader-run-client.ts";
import { clientPage, coreServing, coreStarting, startPath } from "./test-signed-core.ts";

/** The parts of a run against core, the worker's word and the parts mounted heard. */
function partsOf(
  core: { readonly send: FetchRequest; readonly fingerprint: string },
  heard: { readonly told: ClientFilesMessage[]; readonly mounted: (readonly ClientPart[])[] },
  refused: readonly string[] = [],
): RunParts {
  return {
    ...core,
    refusedVersions: () => Promise.resolve(refused),
    inertPage: document,
    mount: (_loader, parts) => {
      heard.mounted.push(parts);
    },
    tellWorker: (message) => {
      heard.told.push(message);
      return Promise.resolve();
    },
  };
}

/** What a loader hands the client, as far as the run reads it. */
const loader = { major: 1 } as const satisfies Partial<OrpheumLoader>;

describe("the core's client, as the loader runs it (D308 §6)", () => {
  it("runs only its own styles and scripts, once its manifest holds under the held key", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    forgetSteps();
    const { run } = await checkedClient(partsOf(await coreServing(clientPage), heard));
    // Told in what happened, should the page fail after.
    expect(stepsSoFar().map((step) => step.replace(/^\d+ ms /, ""))).toEqual([
      "loading the core's client",
      "the core's client is checked and ready to run",
    ]);
    expect(heard.told.map((message) => message.files.map((file) => file.path))).toEqual([
      ["index.html"],
    ]);
    expect(heard.mounted).toEqual([]);
    run(loader as unknown as OrpheumLoader);
    expect(heard.mounted).toEqual([
      [
        {
          tag: "link",
          attributes: [
            ["rel", "stylesheet"],
            ["href", "/assets/index-a.css"],
          ],
        },
        {
          tag: "script",
          attributes: [
            ["type", "module"],
            ["crossorigin", ""],
            ["src", "/assets/index-b.js"],
          ],
        },
      ],
    ]);
  });

  it("runs it under the core's next key where the follow proves the change, and asks only then (D618 §4)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const asked: (readonly [string, string])[] = [];
    const follow = (isProven: boolean): KeyFollowing => ({
      follows: (held, shown) => {
        asked.push([held, shown]);
        return Promise.resolve(isProven);
      },
      followedFrom: (held) => held,
    });
    const before = { ...served, fingerprint: "the-key-before-the-change" };
    await expect(
      checkedClient({ ...partsOf(before, heard), follow: follow(false) }),
    ).rejects.toThrow(ClientRefused);
    await checkedClient({ ...partsOf(before, heard), follow: follow(true) });
    await checkedClient({ ...partsOf(served, heard), follow: follow(true) });
    expect(asked).toEqual([
      ["the-key-before-the-change", served.fingerprint],
      ["the-key-before-the-change", served.fingerprint],
    ]);
  });

  it("runs none of it under another key, with another page, or at a version the discovery refuses", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const refusals: string[] = [];
    for (const parts of [
      partsOf({ ...served, fingerprint: "another-core's-fingerprint" }, heard),
      partsOf(await coreServing(clientPage.replace("index-b", "index-evil")), heard),
      partsOf(served, heard, ["v0.2.0-nas.9"]),
    ]) {
      try {
        await checkedClient(parts);
        refusals.push("ran");
      } catch (problem: unknown) {
        refusals.push(problem instanceof ClientRefused ? problem.reason : "failed");
      }
    }
    expect(refusals).toEqual(["unsigned", "pageChanged", "refusedVersion"]);
    expect(heard.told).toEqual([]);
  });

  it("runs none of it when the core answers that it and this loader do not work together (D586 §6)", async () => {
    const served = await coreServing(clientPage);
    /** The core, answering the question with verdict. */
    const answering =
      (verdict: string): FetchRequest =>
      async (request) =>
        new URL(request.url).pathname === compatPath
          ? Response.json({
              answerVersion: 2,
              role: "core",
              release: "v9.9.9",
              speaks: { loader: [2, 2] },
              verdict,
              verdictMessage: `the core's words for ${verdict}`,
              recoveryUrl: "https://example.invalid/how",
            })
          : await served.send(request);
    const outcomes: string[] = [];
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    for (const verdict of ["askerTooOld", "answererTooOld", "ok", "unknown"]) {
      try {
        await checkedClient(partsOf({ ...served, send: answering(verdict) }, heard));
        outcomes.push(`${verdict}: ran`);
      } catch (problem: unknown) {
        outcomes.push(
          problem instanceof ClientRefused
            ? `${verdict}: ${problem.reason}, ${problem.answer?.verdictMessage ?? "no words"}`
            : `${verdict}: failed`,
        );
      }
    }
    expect(outcomes).toEqual([
      "askerTooOld: incompatible, the core's words for askerTooOld",
      "answererTooOld: incompatible, the core's words for answererTooOld",
      // A core that works with it, or cannot tell, is run; so is one too old to answer, as every
      // test above, whose core answers the question 404.
      "ok: ran",
      "unknown: ran",
    ]);
    // Nothing of a refused client went to the worker: only the two that ran.
    expect(heard.told).toHaveLength(2);
  });

  it("names itself orpheum-loader in its question, its own client (D675 §6)", async () => {
    const served = await coreServing(clientPage);
    const asked: URL[] = [];
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const send: FetchRequest = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === compatPath) {
        asked.push(url);
      }
      return await served.send(request);
    };
    await checkedClient(partsOf({ ...served, send }, heard));
    expect(asked.map((url) => url.searchParams.get("name"))).toEqual(["orpheum-loader"]);
  });

  it("asks the discovery's floor alongside the manifest, not once it has come (D486)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const happened: string[] = [];
    const send: FetchRequest = async (request) => {
      const isManifest = new URL(request.url).pathname === "/api/v1/client-manifest";
      if (isManifest) {
        happened.push("manifest asked");
      }
      const answered = await served.send(request);
      if (isManifest) {
        happened.push("manifest answered");
      }
      return answered;
    };
    const parts: RunParts = {
      ...partsOf({ ...served, send }, heard),
      refusedVersions: () => {
        happened.push("floor asked");
        return Promise.resolve([]);
      },
    };
    await checkedClient(parts);
    expect(happened.indexOf("floor asked")).toBeGreaterThanOrEqual(0);
    expect(happened.indexOf("floor asked")).toBeLessThan(happened.indexOf("manifest answered"));
  });

  it("tells a script of the client's that did not load by its address, never leaving the page blank (the owner's Mac, 2026-10-29)", async () => {
    const failed: string[] = [];
    const loader = { major: 1 } as unknown as OrpheumLoader;
    mountClient(document, {
      loader,
      parts: [
        { tag: "link", attributes: [["href", "/assets/index-a.css"]] },
        { tag: "script", attributes: [["src", "/assets/index-b.js"]] },
      ],
      onFailed: (address) => {
        failed.push(address);
      },
    });
    document.head
      .querySelector('link[href="/assets/index-a.css"]')
      ?.dispatchEvent(new Event("error"));
    // happy-dom loads no script, and says so by the script's error, as a browser does for a 404.
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(failed).toEqual(["/assets/index-b.js?client"]);
  });
});

/** The core's answer to the question, with verdict. */
function compatAnswering(verdict: string): Record<string, unknown> {
  return {
    answerVersion: 2,
    role: "core",
    release: "v9.9.9",
    speaks: { loader: [2, 2] },
    verdict,
    verdictMessage: `the core's words for ${verdict}`,
    recoveryUrl: "",
  };
}

/** The paths of requests, in the order they were sent. */
function pathsOf(asked: readonly Request[]): readonly string[] {
  return asked.map((request) => new URL(request.url).pathname);
}

describe("the core's client, from the core's one start (D723)", () => {
  it("asks the core once, with the session's token, and hands on its first read as the core's text, unread, and the dead ends' site (§1, §2; D807 §2)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const asked: Request[] = [];
    // Not even JSON: the loader neither parses nor checks it; the client does (first-read.ts).
    const firstRead = '{"me":  {"id": 1},  "unread": true  ';
    const send = coreStarting(served, {
      compat: compatAnswering("ok"),
      firstRead,
      deadEndSite: "https://orpheum-app.com/",
      asked,
    });
    const checked = await checkedClient({
      ...partsOf({ ...served, send }, heard),
      token: () => "the-session's-token",
      location: { pathname: "/titles/7", search: "" },
    });
    expect(pathsOf(asked)).toEqual([startPath]);
    expect(asked[0]?.headers.get("Authorization")).toBe("Bearer the-session's-token");
    const question = new URL(asked[0]?.url ?? "").searchParams;
    expect([question.get("role"), question.get("name"), question.get("address")]).toEqual([
      "loader",
      "orpheum-loader",
      "/titles/7",
    ]);
    expect(checked.firstRead).toBe(firstRead);
    // Where every dead end of the page goes, named once (D807 §2).
    expect(checked.deadEndSite).toBe("https://orpheum-app.com/");
    expect(heard.told.map((message) => message.files.map((file) => file.path))).toEqual([
      ["index.html"],
    ]);
    checked.run(loader as unknown as OrpheumLoader);
    expect(heard.mounted).toHaveLength(1);
  });

  it("sends no token where the origin holds none, and no address but the screen's, its season alone", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const sent: { readonly url: string; readonly authorization: string | null }[] = [];
    for (const location of [
      // An invitation's secret, on a screen whose data no start carries.
      { pathname: "/together", search: "?invite=the-invitation-secret" },
      { pathname: "/register", search: "?code=the-invitation-secret" },
      { pathname: "/account", search: "?code=the-invitation-secret&key=the-key-secret" },
      // A screen it carries, with parameters beside its own.
      { pathname: "/series/3", search: "?season=2&code=the-invitation-secret" },
      { pathname: "/titles/5", search: "?code=the-invitation-secret" },
      { pathname: "/", search: "?code=the-invitation-secret" },
    ]) {
      const asked: Request[] = [];
      const send = coreStarting(served, { compat: compatAnswering("ok"), asked });
      await checkedClient({ ...partsOf({ ...served, send }, heard), location });
      sent.push({
        url: asked[0]?.url ?? "",
        authorization: asked[0]?.headers.get("Authorization") ?? null,
      });
    }
    expect(sent.map((request) => request.url).filter((url) => url.includes("secret"))).toEqual([]);
    expect(sent.map((request) => new URL(request.url).searchParams.get("address"))).toEqual([
      null,
      null,
      null,
      "/series/3?season=2",
      "/titles/5",
      "/",
    ]);
    expect(sent.map((request) => request.authorization)).toEqual(Array(6).fill(null));
  });

  it("asks each part apart, with no first read, where the core answers no start of its shape (§4)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const answers: readonly (readonly [string, FetchRequest])[] = [
      ["a core before the start", served.send],
      ["a failed request", () => Promise.reject(new TypeError("the channel closed"))],
      ["an answer not a start's", () => Promise.resolve(Response.json({ compat: "ok" }))],
    ];
    const outcomes: Record<string, unknown> = {};
    for (const [core, answer] of answers) {
      const asked: Request[] = [];
      const send: FetchRequest = async (request) => {
        asked.push(request);
        return new URL(request.url).pathname === startPath
          ? await answer(request)
          : await served.send(request);
      };
      const checked = await checkedClient({
        ...partsOf({ ...served, send }, heard),
        token: () => "the-session's-token",
      });
      outcomes[core] = {
        asked: pathsOf(asked),
        firstRead: checked.firstRead,
        deadEndSite: checked.deadEndSite,
      };
    }
    const apart = {
      asked: [startPath, compatPath, "/api/v1/client-manifest", "/"],
      firstRead: undefined,
      // No site: the page's dead ends say it can be closed (D807 §4).
      deadEndSite: undefined,
    };
    expect(outcomes).toEqual({
      "a core before the start": apart,
      "a failed request": apart,
      "an answer not a start's": apart,
    });
  });

  it("refuses from the start as asked apart: another key's manifest, a changed page, a version refused, a refusing answer, and asks nothing more", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const changed = await coreServing(clientPage.replace("index-b", "index-evil"));
    const runs: {
      readonly core: Awaited<ReturnType<typeof coreServing>>;
      readonly verdict: string;
      readonly fingerprint: string;
      readonly refused: readonly string[];
    }[] = [
      { core: served, verdict: "ok", fingerprint: "another-core's-fingerprint", refused: [] },
      { core: changed, verdict: "ok", fingerprint: changed.fingerprint, refused: [] },
      { core: served, verdict: "ok", fingerprint: served.fingerprint, refused: ["v0.2.0-nas.9"] },
      { core: served, verdict: "askerTooOld", fingerprint: served.fingerprint, refused: [] },
    ];
    const outcomes: string[] = [];
    for (const run of runs) {
      const asked: Request[] = [];
      const send = coreStarting(run.core, { compat: compatAnswering(run.verdict), asked });
      try {
        await checkedClient(partsOf({ send, fingerprint: run.fingerprint }, heard, run.refused));
        outcomes.push("ran");
      } catch (problem: unknown) {
        outcomes.push(problem instanceof ClientRefused ? problem.reason : String(problem));
      }
      expect(pathsOf(asked)).toEqual([startPath]);
    }
    expect(outcomes).toEqual(["unsigned", "pageChanged", "refusedVersion", "incompatible"]);
    expect(heard.told).toEqual([]);
  });

  it("reads the start of a core before version 2, its answer of version 1 under compat (D785 §2)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const outcomes: string[] = [];
    for (const verdict of ["ok", "askerTooOld"]) {
      const before = {
        compat: 1,
        role: "core",
        release: "v0.9.0",
        speaks: { loader: [2, 2] },
        verdict,
        words: `the core's words for ${verdict}`,
        recover: "",
      };
      const send = coreStarting(served, { compat: before, asked: [] });
      try {
        await checkedClient(partsOf({ ...served, send }, heard));
        outcomes.push("ran");
      } catch (problem: unknown) {
        outcomes.push(
          problem instanceof ClientRefused
            ? `${problem.reason}: ${problem.answer?.verdictMessage ?? "no words"}`
            : String(problem),
        );
      }
    }
    expect(outcomes).toEqual(["ran", "incompatible: the core's words for askerTooOld"]);
  });
});

/** The link a core is reached by directly, at its own origin (D776 §2). */
const directLink: Link = {
  origin: "https://k7xq2.client.example",
  kind: "t",
  secret: "abcdefghjkmnpqrstvwxyz0123456",
};

/**
 * served, answering POST /link-proof as a core whose id is coreId: with proof of its key, or with
 * what answer says in its stead; each body asked kept in asked.
 */
function provingByLink(
  served: Awaited<ReturnType<typeof coreServing>>,
  by: {
    readonly coreId: string;
    readonly asked?: unknown[];
    readonly answer?: (proven: { coreId: string; publicKey: string; proof: string }) => Response;
  },
): FetchRequest {
  const { coreId, asked = [], answer = (proven) => Response.json(proven) } = by;
  return async (request) => {
    if (new URL(request.url).pathname !== "/api/v1/link-proof") {
      return await served.send(request);
    }
    const body = (await request.json()) as { hash: string; nonce: string };
    asked.push(body);
    const publicKey = served.manifestBody.publicKey;
    const proof = await directProofOf(await linkRoot(directLink), {
      coreId,
      nonce: fromBase64(body.nonce),
      publicKey: fromBase64(publicKey),
    });
    return answer({ coreId, publicKey, proof });
  };
}

/** What a refused check reads as: a link that does not work, a refusal's reason, or another failure. */
function refusalOf(problem: unknown): string {
  if (problem instanceof NotFound) {
    return "notFound";
  }
  return problem instanceof ClientRefused ? problem.reason : "failed";
}

describe("a core reached directly by a link, which proves its key by it first (D776 §10, §11)", () => {
  it("takes the key the core proves by the link, asked with the link's hash and a fresh nonce", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const asked: { hash: string; nonce: string }[] = [];
    const send = provingByLink(served, { coreId: "k7xq2", asked });
    const checked = await checkedClient({
      ...partsOf({ send, fingerprint: "" }, heard),
      byLink: { link: directLink, coreId: "k7xq2" },
    });
    expect(checked.fingerprint).toBe(served.fingerprint);
    const hash = await linkLocateHash(await linkRoot(directLink));
    expect(asked.map((body) => body.hash)).toEqual([hash]);
    expect(fromBase64(asked[0]?.nonce ?? "")).toHaveLength(32);
    expect(heard.told.map((message) => message.files.map((file) => file.path))).toEqual([
      ["index.html"],
    ]);
  });

  it("tells a core that proves another key or another id as the link not working, one that answers no proof as refused, and runs none of it", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const other = await coreServing(clientPage);
    const refusals: string[] = [];
    for (const send of [
      provingByLink(served, {
        coreId: "k7xq2",
        answer: (proven) =>
          Response.json({
            ...proven,
            proof: proven.proof.replace(/^./, (c) => (c === "A" ? "B" : "A")),
          }),
      }),
      provingByLink(served, {
        coreId: "k7xq2",
        answer: (proven) => Response.json({ ...proven, publicKey: other.manifestBody.publicKey }),
      }),
      provingByLink(served, { coreId: "zz9zz" }),
      provingByLink(served, { coreId: "k7xq2", answer: () => new Response("", { status: 500 }) }),
    ]) {
      try {
        await checkedClient({
          ...partsOf({ send, fingerprint: "" }, heard),
          byLink: { link: directLink, coreId: "k7xq2" },
        });
        refusals.push("ran");
      } catch (problem: unknown) {
        refusals.push(refusalOf(problem));
      }
    }
    // A proof not the link's is told as a link that does not work (the owner, 2026-12-21).
    expect(refusals).toEqual(["notFound", "notFound", "notFound", "unsigned"]);
    expect(heard.told).toEqual([]);
  });

  it("tells a core that finds no link by its hash as not found (D778 §3)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const send = provingByLink(served, {
      coreId: "k7xq2",
      answer: () => new Response("", { status: 404 }),
    });
    await expect(
      checkedClient({
        ...partsOf({ send, fingerprint: "" }, heard),
        byLink: { link: directLink, coreId: "k7xq2" },
      }),
    ).rejects.toThrow(NotFound);
    expect(heard.told).toEqual([]);
  });

  it("never asks again for a key it holds, nor takes another core's in its stead (§11)", async () => {
    const heard = { told: [] as ClientFilesMessage[], mounted: [] as (readonly ClientPart[])[] };
    const served = await coreServing(clientPage);
    const other = await coreServing(clientPage);
    const asked: unknown[] = [];
    const checked = await checkedClient({
      ...partsOf(
        {
          send: provingByLink(served, { coreId: "k7xq2", asked }),
          fingerprint: served.fingerprint,
        },
        heard,
      ),
      byLink: { link: directLink, coreId: "k7xq2" },
    });
    expect(checked.fingerprint).toBe(served.fingerprint);
    // Another core, proving its own key by the link, is refused under the one held.
    await expect(
      checkedClient({
        ...partsOf(
          {
            send: provingByLink(other, { coreId: "k7xq2", asked }),
            fingerprint: served.fingerprint,
          },
          heard,
        ),
        byLink: { link: directLink, coreId: "k7xq2" },
      }),
    ).rejects.toThrow(ClientRefused);
    expect(asked).toEqual([]);
  });
});
