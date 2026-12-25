// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { chunkModules, recordChunkModules, type BuiltFile } from "./chunk-record.ts";

const bundle: Record<string, BuiltFile> = {
  "assets/loader-main-x.js": {
    type: "chunk",
    moduleIds: [
      "/repo/web/apps/web/src/loader-main.tsx",
      "/repo/web/apps/web/src/client-main.tsx?client",
      "/repo/web/node_modules/react/index.js",
      "\0vite/preload-helper.js",
      "/repo/web/packages/sdk/src/discovery.ts",
      "/repo/web/apps/web/src/loader-main.tsx",
    ],
  },
  "assets/logo-y.svg": { type: "asset" },
};

const held = [
  "web/apps/web/src/client-main.tsx",
  "web/apps/web/src/loader-main.tsx",
  "web/packages/sdk/src/discovery.ts",
];

describe("chunkModules", () => {
  it("lists each chunk's own files from the repository's root, without a query, and no asset", () => {
    expect(chunkModules(bundle, "/repo")).toEqual({ "assets/loader-main-x.js": held });
  });

  it("names a chunk by its path under the site, as a page fetching it names it", () => {
    // The receiver is served under /cast/: a test that opened it loaded /cast/assets/….js.
    expect(chunkModules(bundle, "/repo/", "cast/")).toEqual({
      "cast/assets/loader-main-x.js": held,
    });
  });
});

describe("recordChunkModules", () => {
  /** The files a plugin wrote, by path, and the directories it made. */
  function writer(): {
    files: Map<string, string>;
    made: string[];
    makeDirectory: (d: string) => void;
    writeFileSync: (f: string, t: string) => void;
  } {
    const files = new Map<string, string>();
    const made: string[] = [];
    return {
      files,
      made,
      makeDirectory: (directory) => made.push(directory),
      writeFileSync: (file, text) => files.set(file, text),
    };
  }

  it("writes the build's record into the map's directory, under the build's name", () => {
    const write = writer();
    recordChunkModules(
      { directory: "/map", build: "cast", repoRoot: "/repo", served: "cast/" },
      write,
    ).writeBundle({}, bundle);
    expect(write.made).toEqual(["/map"]);
    expect(JSON.parse(write.files.get("/map/modules-cast.json") ?? "null")).toEqual({
      "cast/assets/loader-main-x.js": held,
    });
  });

  it("writes nothing outside the browser map's run", () => {
    for (const directory of [undefined, ""]) {
      const write = writer();
      recordChunkModules({ directory, build: "client", repoRoot: "/repo" }, write).writeBundle(
        {},
        bundle,
      );
      expect(write.files.size + write.made.length).toBe(0);
    }
  });
});
