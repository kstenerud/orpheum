// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import { askCompat, compatAnswerOf, compatPath, type CompatQuestion } from "./compat.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** Version 1 of the answer as Go's discovery/compat freezes it: its golden, which only the owner changes. */
const golden = (await vi.importActual<FileReading>("node:fs")).readFileSync(
  new URL("../../../../discovery/compat/testdata/golden/compat-v1.json", import.meta.url),
  "utf8",
);

const question: CompatQuestion = {
  role: "web-client",
  release: "v0.9.0",
  speaks: { api: [1, 1], loader: [1, 2] },
};

/** A fetch that answers every request with status and body, and keeps the URLs it was asked. */
function answering(body: string, status = 200): { send: typeof fetch; asked: string[] } {
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    // askCompat fetches by a URL's text alone.
    asked.push(typeof input === "string" ? input : "");
    return Promise.resolve(new Response(body, { status }));
  };
  return { send, asked };
}

describe("the compatibility answer", () => {
  it("reads the frozen golden as Go writes it", () => {
    expect(compatAnswerOf(JSON.parse(golden))).toEqual({
      kind: "answered",
      compat: 1,
      role: "core",
      release: "v0.8.19",
      speaks: { api: [1, 1], "discovery-core": [1, 1], loader: [1, 1], together: [3, 3] },
      verdict: "askerTooOld",
      words:
        "This page is older than this server can work with. Reload it to get the server's own.",
      recover: "https://example.org/",
    });
  });

  it("passes over keys it does not know and reads a verdict it does not know as unknown", () => {
    const answer = compatAnswerOf({
      ...(JSON.parse(golden) as object),
      verdict: "discoveryTooOld",
      later: { anything: true },
      speaks: { api: [1, 2], odd: [1], negative: [-1, 1], text: "1-1", fraction: [1.5, 2] },
    });
    expect(answer?.verdict).toBe("unknown");
    expect(answer?.speaks).toEqual({ api: [1, 2] });
    expect(answer?.words).toContain("older than this server");
  });

  it("reads a field missing or of another type as empty, and no version as version 1", () => {
    expect(compatAnswerOf({ words: 7 })).toEqual({
      kind: "answered",
      compat: 1,
      role: "",
      release: "",
      speaks: {},
      verdict: "unknown",
      words: "",
      recover: "",
    });
  });

  it("is no answer when the body is no object", () => {
    for (const body of [null, "ok", 1, ["ok"]]) {
      expect(compatAnswerOf(body)).toBeUndefined();
    }
  });
});

describe("asking the question", () => {
  it("asks for version 1, saying the asker's role, release and ranges", async () => {
    const { send, asked } = answering(golden);
    const result = await askCompat("https://core.example/", question, { fetch: send });
    expect(result.kind).toBe("answered");
    const url = new URL(asked[0] ?? "");
    expect(url.origin + url.pathname).toBe(`https://core.example${compatPath}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      compat: "1",
      role: "web-client",
      release: "v0.9.0",
      speaks: "api:1-1,loader:1-2",
    });
  });

  it("says the asker's name where the question gives one (D675 §6)", async () => {
    const { send, asked } = answering(golden);
    await askCompat("https://core.example/", { ...question, name: "orpheum-web" }, { fetch: send });
    expect(new URL(asked[0] ?? "").searchParams.get("name")).toBe("orpheum-web");
  });

  it("reads the answerer's name, and none as absent (D675 §6)", () => {
    const named = { ...(JSON.parse(golden) as Record<string, unknown>), name: "orpheum-core" };
    expect(compatAnswerOf(named)).toMatchObject({ name: "orpheum-core" });
    expect(compatAnswerOf(JSON.parse(golden))).not.toHaveProperty("name");
  });

  it("could not ask when the fetch fails, never throwing", async () => {
    const failing: typeof fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    const result = await askCompat("https://core.example", question, { fetch: failing });
    expect(result).toEqual({
      kind: "couldNotAsk",
      reason: expect.stringContaining("Failed to fetch") as unknown,
    });
  });

  it("could not ask when an answerer older than the question answers a page, or no 200", async () => {
    for (const [body, status] of [
      ["<!doctype html><title>Orpheum</title>", 200],
      ["[1, 2]", 200],
      [golden, 404],
    ] as const) {
      const { send } = answering(body, status);
      expect((await askCompat("https://core.example", question, { fetch: send })).kind).toBe(
        "couldNotAsk",
      );
    }
  });
});
