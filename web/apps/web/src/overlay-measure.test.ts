// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { captionGapOf, coveredShareOf } from "./overlay-measure.ts";

describe("the share of the stage a caption stands above", () => {
  it("keeps a gap above the rows on a computer, and none in a phone's layout", () => {
    const rowsPx = 120;
    const stagePx = 360;
    expect(coveredShareOf(rowsPx, stagePx, captionGapOf(false))).toBeCloseTo(136 / 360, 6);
    // The owner, 2026-12-03: on a phone the caption should be a little closer to the scrub bar.
    expect(coveredShareOf(rowsPx, stagePx, captionGapOf(true))).toBeCloseTo(120 / 360, 6);
  });

  it("is unknown until the rows and the stage are measured, and never more than the whole", () => {
    expect(coveredShareOf(0, 360, 16)).toBeUndefined();
    expect(coveredShareOf(120, 0, 16)).toBeUndefined();
    expect(coveredShareOf(400, 360, 16)).toBe(1);
  });
});
