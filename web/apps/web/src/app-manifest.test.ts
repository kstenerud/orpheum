// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** One member of the manifest, which is JSON with names in its own style. */
function memberOf(manifest: unknown, name: string): unknown {
  return typeof manifest === "object" && manifest !== null
    ? Reflect.get(manifest, name)
    : undefined;
}

describe("the client's manifest (public/manifest.webmanifest)", () => {
  it("names the app by the id a browser computed for it before it had one (D715 §1)", async () => {
    const { readFileSync } = await vi.importActual<FileReading>("node:fs");
    const manifest: unknown = JSON.parse(
      readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
    );

    // Without an `id` a browser names the app by its start_url, "/". Another id here would make
    // every client already installed another app from the one the Install button offers.
    expect(memberOf(manifest, "id")).toBe("/");
    expect(memberOf(manifest, "start_url")).toBe("/");
  });
});
