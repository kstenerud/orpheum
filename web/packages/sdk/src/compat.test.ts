// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import {
  askCompat,
  compatAnswerOf,
  compatBoundaries,
  compatGreasePrefix,
  compatPath,
  compatQueryOf,
  compatReaders,
  compatVersion,
  type CompatQuestion,
} from "./compat.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
  readonly existsSync: (file: URL) => boolean;
}

const fs = await vi.importActual<FileReading>("node:fs");

/** A file of Go's discovery/compat testdata. */
function compatTestdata(file: string): URL {
  return new URL(`../../../../discovery/compat/testdata/${file}`, import.meta.url);
}

/** The golden of a version of the answer as Go's discovery/compat freezes it, which only the owner changes. */
function goldenFile(version: number): URL {
  return compatTestdata(`golden/compat-v${String(version)}.json`);
}

/** The versions from 1 to the newest this reader reads. */
const everyVersion = Array.from({ length: compatVersion }, (_, index) => index + 1);

const golden = fs.readFileSync(goldenFile(compatVersion), "utf8");

/** What every golden holds, in the newest shape: each version writes the same answer. */
const goldenAnswer = {
  kind: "answered",
  role: "core",
  release: "v0.8.19",
  speaks: { api: [1, 1], "discovery-core": [1, 1], loader: [1, 1], together: [3, 3] },
  verdict: "askerTooOld",
  verdictMessage:
    "This page is older than this server can work with. Reload it to get the server's own.",
  recoveryUrl: "https://example.org/",
};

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

describe("every version of the answer (D785 §1)", () => {
  it("has a reader for each version from 1 to the newest, and none past it", () => {
    expect(Object.keys(compatReaders).map(Number)).toEqual(everyVersion);
  });

  it.each(everyVersion)("reads version %i's golden as Go writes it", (version) => {
    expect(compatAnswerOf(JSON.parse(fs.readFileSync(goldenFile(version), "utf8")))).toEqual({
      ...goldenAnswer,
      answerVersion: version,
    });
  });

  it("has a golden for no version past the newest, so a raise of Go's alone is seen", () => {
    expect(fs.existsSync(goldenFile(compatVersion + 1))).toBe(false);
  });

  it.each(["core-answer.json", "discovery-answer.json"])(
    "reads what v0.8.44 answered, its %s, in version 1 (D785 §5)",
    (file) => {
      const answer = compatAnswerOf(
        JSON.parse(fs.readFileSync(compatTestdata(`releases/v0.8.44/${file}`), "utf8")),
      );
      expect(answer).toMatchObject({ answerVersion: 1, release: "v0.8.44", verdict: "ok" });
      expect(answer?.verdictMessage).toContain("v0.8.44");
    },
  );

  it("names the boundaries and the grease prefix as Go's twin fixture does (D785 §4)", () => {
    const twin = JSON.parse(fs.readFileSync(compatTestdata("boundaries.json"), "utf8")) as {
      readonly boundaries: readonly string[];
      readonly greasePrefix: string;
    };
    expect(Object.values(compatBoundaries).sort()).toEqual(twin.boundaries);
    expect(compatGreasePrefix).toBe(twin.greasePrefix);
  });
});

describe("the compatibility answer", () => {
  it("passes over keys it does not know and reads a verdict it does not know as unknown", () => {
    const answer = compatAnswerOf({
      ...(JSON.parse(golden) as object),
      verdict: "discoveryTooOld",
      later: { anything: true },
      speaks: { api: [1, 2], odd: [1], negative: [-1, 1], text: "1-1", fraction: [1.5, 2] },
    });
    expect(answer?.verdict).toBe("unknown");
    expect(answer?.speaks).toEqual({ api: [1, 2] });
    expect(answer?.verdictMessage).toContain("older than this server");
  });

  it("reads a field missing or of another type as empty, and no version as version 1", () => {
    expect(compatAnswerOf({ words: 7 })).toEqual({
      kind: "answered",
      answerVersion: 1,
      role: "",
      release: "",
      speaks: {},
      verdict: "unknown",
      verdictMessage: "",
      recoveryUrl: "",
    });
  });

  it("reads each version's words by that version's keys, answerVersion before compat", () => {
    const both = { words: "one", recover: "/one", verdictMessage: "two", recoveryUrl: "/two" };
    expect(compatAnswerOf({ ...both, compat: 1 })).toMatchObject({
      answerVersion: 1,
      verdictMessage: "one",
      recoveryUrl: "/one",
    });
    expect(compatAnswerOf({ ...both, answerVersion: 2, compat: 1 })).toMatchObject({
      answerVersion: 2,
      verdictMessage: "two",
      recoveryUrl: "/two",
    });
  });

  it("reads a version newer than its own by its newest reader", () => {
    expect(
      compatAnswerOf({ answerVersion: compatVersion + 1, verdictMessage: "newer", verdict: "ok" }),
    ).toMatchObject({ answerVersion: compatVersion + 1, verdict: "ok", verdictMessage: "newer" });
  });

  it("is no answer when the body is no object", () => {
    for (const body of [null, "ok", 1, ["ok"]]) {
      expect(compatAnswerOf(body)).toBeUndefined();
    }
  });
});

describe("asking the question", () => {
  it("asks for the newest version, saying the asker's role, release and ranges and a grease boundary", async () => {
    const { send, asked } = answering(golden);
    const result = await askCompat("https://core.example/", question, { fetch: send });
    expect(result.kind).toBe("answered");
    const url = new URL(asked[0] ?? "");
    expect(url.origin + url.pathname).toBe(`https://core.example${compatPath}`);
    const { speaks, ...said } = Object.fromEntries(url.searchParams);
    expect(said).toEqual({
      answerVersion: String(compatVersion),
      role: "web-client",
      release: "v0.9.0",
    });
    expect(speaks).toMatch(/^api:1-1,loader:1-2,grease-\d+:0-0$/u);
  });

  it("names the grease boundary it is given, and no other key of a version", () => {
    expect(compatQueryOf(question, 7)).toBe(
      "answerVersion=2&role=web-client&release=v0.9.0&speaks=api%3A1-1%2Cloader%3A1-2%2Cgrease-7%3A0-0",
    );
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
