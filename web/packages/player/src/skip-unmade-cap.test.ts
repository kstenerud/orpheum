// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { skipsAtMostMs } from "./skip-unmade.ts";

/** What the test reads of node:fs: the player's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** internal/core/chunks/testdata/skip-unmade.json, the cap the server's start keeps to too. */
interface SkipUnmade {
  readonly skipsAtMostMs: number;
}

const shared = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/chunks/testdata/skip-unmade.json", import.meta.url),
    "utf8",
  ),
) as SkipUnmade;

describe("the stretch of chunks not made a playback steps over", () => {
  it("is at most the cap the server's start keeps to, by the file both read", () => {
    // the owner, 2026-12-07: "Stop skipping at 120s"; the core's skipUnmadeMostMs is pinned to it too
    expect(skipsAtMostMs).toBe(shared.skipsAtMostMs);
  });
});
