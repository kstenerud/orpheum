// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { backgroundChangeWaits } from "./polling.ts";
import { parseRoute } from "./router.ts";

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** Reads one of the files of values the core's tests hold its own side to (D642). */
async function sharedFile(pathFromRoot: string): Promise<unknown> {
  const { readFileSync } = await vi.importActual<FileReading>("node:fs");
  return JSON.parse(readFileSync(new URL(`../../../../${pathFromRoot}`, import.meta.url), "utf8"));
}

/** discovery/strangerreport/testdata/client-routes.json: the pages a stranger's report may name. */
interface ClientRoutes {
  readonly patterns: readonly string[];
  readonly paths: readonly string[];
}

function isClientRoutes(value: unknown): value is ClientRoutes {
  return typeof value === "object" && value !== null && "patterns" in value && "paths" in value;
}

/** A path one of the file's patterns matches: its optional slash left out, its id 17. */
function pathOf(pattern: string): string {
  return pattern
    .replace(/^\^/u, "")
    .replace(/\$$/u, "")
    .replace("/?", "")
    .replace("([1-9]\\d{0,15})", "17");
}

describe("what the web client keeps equal to the core, by the files both sides' tests read (D642)", () => {
  it("waits for background changes as the screen-refresh settings start", async () => {
    const starts = await sharedFile("internal/core/settings/testdata/client-starts.json");
    expect(starts).toMatchObject({ backgroundChangeWaits });
  });

  it("routes every page a stranger's problem report may name", async () => {
    const routes = await sharedFile("discovery/strangerreport/testdata/client-routes.json");
    if (!isClientRoutes(routes)) {
      throw new Error("client-routes.json holds no patterns and paths");
    }
    const paths = [...routes.patterns.map(pathOf), ...routes.paths];
    expect(paths.length).toBeGreaterThan(30);
    const unrouted = paths.filter(
      (path) => path === "" || parseRoute(path, "").screen === "not-found",
    );
    expect(unrouted).toEqual([]);
  });
});
