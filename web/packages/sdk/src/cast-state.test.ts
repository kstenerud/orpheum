// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { castSilentAfterMs } from "./cast-state.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

const hubSource = (await vi.importActual<FileReading>("node:fs")).readFileSync(
  new URL("../../../../internal/core/together/cast.go", import.meta.url),
  "utf8",
);

describe("a cast's castee's silence, as the core times it", () => {
  it("is the core's CastSilentAfter", () => {
    const seconds = /^const CastSilentAfter = (\d+) \* time\.Second$/mu.exec(hubSource)?.[1];
    expect(seconds).toBeDefined();
    expect(castSilentAfterMs).toBe(Number(seconds) * 1000);
  });
});
