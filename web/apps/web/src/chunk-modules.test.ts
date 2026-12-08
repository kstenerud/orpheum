// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { chunkModules, pageWeights, pagesHolding, type LinkedChunk } from "./chunk-modules.ts";

describe("chunkModules", () => {
  it("lists each chunk's own files from the repository's root, without a query, and no asset", () => {
    expect(
      chunkModules(
        {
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
        },
        "/repo",
      ),
    ).toEqual({
      "assets/loader-main-x.js": [
        "web/apps/web/src/client-main.tsx",
        "web/apps/web/src/loader-main.tsx",
        "web/packages/sdk/src/discovery.ts",
      ],
    });
  });
});

/** A chunk of a made-up build: its modules and the chunks it imports. */
function chunk(moduleIds: readonly string[], imports: readonly string[]): LinkedChunk {
  return { type: "chunk", moduleIds, imports };
}

describe("pagesHolding", () => {
  it("names each page whose chunks, imported statically at any depth, hold the module, and no other", () => {
    const hls = "/repo/web/node_modules/hls.js/dist/hls.mjs";
    const pages = pagesHolding(
      {
        "main.js": chunk(["/repo/web/src/main.tsx"], ["shared.js"]),
        "title.js": chunk(["/repo/web/src/title.tsx"], ["shared.js"]),
        "play.js": chunk(["/repo/web/src/play.tsx"], ["middle.js"]),
        // A page a chunk shares with what imports it statically: no chunk of its own.
        "middle.js": chunk(
          ["/repo/web/src/middle.ts", "/repo/web/src/viewer.tsx"],
          ["player.js", "shared.js"],
        ),
        "player.js": chunk(["/repo/web/src/player.ts", hls], []),
        "shared.js": chunk(["/repo/web/src/shared.ts"], []),
        "logo.svg": { type: "asset" },
      },
      [
        "/repo/web/src/viewer.tsx",
        "/repo/web/src/title.tsx",
        "/repo/web/src/play.tsx",
        "/repo/web/src/main.tsx",
        "/repo/web/src/gone.tsx",
      ],
      (moduleId) => moduleId.includes("/node_modules/hls.js/"),
    );
    expect(pages).toEqual(["/repo/web/src/play.tsx", "/repo/web/src/viewer.tsx"]);
  });
});

describe("pageWeights", () => {
  it("sums each page's chunk and all it imports statically, a chunk two paths reach counted once", () => {
    const weights = pageWeights(
      {
        "main.js": { ...chunk(["/repo/web/src/main.tsx"], ["shared.js", "react.js"]), code: "12" },
        "title.js": { ...chunk(["/repo/web/src/title.tsx"], ["shared.js"]), code: "123" },
        "shared.js": { ...chunk(["/repo/web/src/shared.ts"], ["react.js"]), code: "1234" },
        "react.js": { ...chunk([], []), code: "12345" },
        // What only an `import()` reaches weighs nothing on the page that asks for it.
        "play.js": { ...chunk(["/repo/web/src/play.tsx"], []), code: "123456" },
        "logo.svg": { type: "asset" },
      },
      ["/repo/web/src/title.tsx", "/repo/web/src/main.tsx", "/repo/web/src/gone.tsx"],
      (code) => code.length,
    );
    expect(weights).toEqual({ "/repo/web/src/main.tsx": 11, "/repo/web/src/title.tsx": 12 });
  });
});
