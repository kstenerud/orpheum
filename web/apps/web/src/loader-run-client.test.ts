// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import {
  compatPath,
  forgetSteps,
  stepsSoFar,
  type FetchRequest,
  type KeyFollowing,
} from "@orpheum/sdk";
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
import { clientPage, coreServing } from "./test-signed-core.ts";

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
    const run = await checkedClient(partsOf(await coreServing(clientPage), heard));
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
              compat: 1,
              role: "core",
              release: "v9.9.9",
              speaks: { loader: [2, 2] },
              verdict,
              words: `the core's words for ${verdict}`,
              recover: "https://example.invalid/how",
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
            ? `${verdict}: ${problem.reason}, ${problem.answer?.words ?? "no words"}`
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
