// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { attentionCountOf } from "./attention-count.ts";
import type { NeedsAttentionCounts } from "./needs-attention-read.ts";

/** An answer of what needs the admin with every count at none and no pages. */
const nothing: NeedsAttentionCounts = {
  copyRefusedAtMs: 0,
  copyRefusedFrom: "",
  diskCount: 0,
  filmsWithoutSound: [],
  filmsWithoutSoundCount: 0,
  matchCount: 0,
  rekeyEquivocatedAtMs: 0,
  rootCount: 0,
  seriesReadWrongly: [],
  seriesReadWronglyCount: 0,
  stoodAsideAtMs: 0,
  unknownFailureAlertCount: 0,
  unreadCount: 0,
  waitingRootCount: 0,
};

describe("how many things need the admin (D723 §7)", () => {
  it("is the total the server worked out, whatever the parts beside it add up to", () => {
    expect(attentionCountOf({ ...nothing, rootCount: 2, matchCount: 1, attentionCount: 5 })).toBe(
      5,
    );
    expect(attentionCountOf({ ...nothing, rootCount: 2, attentionCount: 0 })).toBe(0);
  });

  it("is counted here only from a server's answer before the total, by that server's own rule", () => {
    expect(attentionCountOf({ ...nothing, rootCount: 2, matchCount: 1 })).toBe(3);
    expect(attentionCountOf({ ...nothing, copyRefusedAtMs: 9000 })).toBe(1);
  });
});
