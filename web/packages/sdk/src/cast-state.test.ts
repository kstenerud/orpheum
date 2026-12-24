// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { castSilentAfterMs } from "./cast-state.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The span the core's together.CastSilentAfter is too, held to it by its Go test. */
interface CastSilence {
  readonly castSilentAfterMs: number;
}

const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/together/testdata/cast-silence.json", import.meta.url),
    "utf8",
  ),
) as CastSilence;

describe("a cast's castee's silence, as the core times it", () => {
  it("is the core's CastSilentAfter", () => {
    expect(vectors.castSilentAfterMs % 1000 === 0 && vectors.castSilentAfterMs > 0).toBe(true);
    expect(castSilentAfterMs).toBe(vectors.castSilentAfterMs);
  });
});
