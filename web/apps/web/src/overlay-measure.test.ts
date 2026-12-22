// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { isBackAboveTheTimeline } from "./overlay-measure.ts";

describe("where full screen's way back stands (D787, P7, P8)", () => {
  it("stays in the buttons' row while the transport keeps the row's middle and 16 px from the end's buttons", () => {
    // A 1400 px row whose transport is 300 px: 550 px each side; the end's buttons take 400.
    expect(isBackAboveTheTimeline(1400, 300, 400)).toBe(false);
    expect(isBackAboveTheTimeline(1400, 300, 534)).toBe(false);
  });

  it("goes above the timeline where the end's buttons would come within 16 px of the transport", () => {
    expect(isBackAboveTheTimeline(1400, 300, 535)).toBe(true);
    expect(isBackAboveTheTimeline(640, 300, 200)).toBe(true);
  });
});
