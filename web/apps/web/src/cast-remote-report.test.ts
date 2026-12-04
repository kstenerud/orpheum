// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { receiverReportedNow } from "./cast-remote-report.tsx";

describe("the receiver's playback in a report from the cast's remote (proposals-2026-12-02 E6)", () => {
  it("names the playback the receiver said it plays by, and none where it said none", () => {
    const report = { fileId: 12, snapshot: undefined };
    expect(receiverReportedNow(report, { playbackId: 812, delivery: "direct" }, 0).playbackId).toBe(
      812,
    );
    expect(receiverReportedNow(report, { delivery: "direct" }, 0)).not.toHaveProperty("playbackId");
  });
});
