// SPDX-License-Identifier: MPL-2.0

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { longestSubtitleOffsetMs } from "./subtitles.tsx";

/** internal/core/together/testdata/offset-bounds.json, the bounds the Watch Together hub keeps to. */
interface OffsetBounds {
  readonly subtitleOffsetMostMs: number;
}

const shared = JSON.parse(
  readFileSync(
    path.join(
      import.meta.dirname,
      "../../../../internal/core/together/testdata/offset-bounds.json",
    ),
    "utf8",
  ),
) as OffsetBounds;

describe("the furthest a film's subtitles move", () => {
  it("is the hub's bound, by the file both read (go-ts-twin-rules-2026-12-07 §3.7)", () => {
    expect(longestSubtitleOffsetMs).toBe(shared.subtitleOffsetMostMs);
  });
});
