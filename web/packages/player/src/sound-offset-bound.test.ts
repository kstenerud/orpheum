// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { longestSoundOffsetMs } from "./heard-volume.ts";

/** What the test reads of node:fs: the player's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** internal/core/together/testdata/offset-bounds.json, the bounds the Watch Together hub keeps to. */
interface OffsetBounds {
  readonly soundOffsetMostMs: number;
}

const shared = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/together/testdata/offset-bounds.json", import.meta.url),
    "utf8",
  ),
) as OffsetBounds;

describe("the furthest a sound moves from its picture", () => {
  it("is the hub's bound, by the file both read (go-ts-twin-rules-2026-12-07 §3.7)", () => {
    expect(longestSoundOffsetMs).toBe(shared.soundOffsetMostMs);
  });
});
