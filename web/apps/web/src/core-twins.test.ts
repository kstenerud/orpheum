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

/** internal/core/api/testdata/start-screens.json: the addresses whose screen a start names (D723 §3). */
interface StartScreens {
  readonly screens: readonly {
    readonly address: string;
    readonly screen: string;
    readonly id?: number;
    readonly season?: number;
  }[];
}

function isStartScreens(value: unknown): value is StartScreens {
  return (
    typeof value === "object" &&
    value !== null &&
    "screens" in value &&
    Array.isArray(value.screens)
  );
}

/** A route's screen, id and season, as the core names them in a start. */
function namedScreen(pathname: string, search: string): Record<string, unknown> {
  const route = parseRoute(pathname, search);
  if (route.screen === "title") {
    return { screen: route.screen, id: route.itemId };
  }
  if (route.screen === "series-page") {
    return route.season === undefined
      ? { screen: route.screen, id: route.collectionId }
      : { screen: route.screen, id: route.collectionId, season: route.season };
  }
  return { screen: route.screen };
}

describe("what the web client keeps equal to the core, by the files both sides' tests read (D642)", () => {
  it("routes each address whose screen a start names to that screen, its id and its season", async () => {
    const file = await sharedFile("internal/core/api/testdata/start-screens.json");
    if (!isStartScreens(file)) {
      throw new Error("start-screens.json holds no screens");
    }
    expect(file.screens.length).toBeGreaterThan(5);
    for (const { address, ...named } of file.screens) {
      const [pathname = "", query] = address.split("?", 2);
      const search = query === undefined ? "" : `?${query}`;
      expect({ address, ...namedScreen(pathname, search) }).toEqual({ address, ...named });
    }
  });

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
