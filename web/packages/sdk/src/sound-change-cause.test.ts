// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  soundChangeCauseHoldsMs,
  soundChangeCauseOf,
  soundChangedBy,
} from "./sound-change-cause.ts";

describe("what changed an element's sound (D898 §3)", () => {
  it("is the cause its code said, for soundChangeCauseHoldsMs, then none: the browser's", () => {
    const media = {};
    let nowMs = 1000;
    const clock = (): number => nowMs;
    expect(soundChangeCauseOf(media, clock)).toBeUndefined();
    soundChangedBy(media, "keyboard", clock);
    nowMs += soundChangeCauseHoldsMs;
    expect(soundChangeCauseOf(media, clock)).toBe("keyboard");
    nowMs += 1;
    expect(soundChangeCauseOf(media, clock)).toBeUndefined();
  });

  it("is each element's own, the last said", () => {
    const media = {};
    const other = {};
    const clock = (): number => 0;
    soundChangedBy(media, "player", clock);
    soundChangedBy(media, "control", clock);
    expect(soundChangeCauseOf(media, clock)).toBe("control");
    expect(soundChangeCauseOf(other, clock)).toBeUndefined();
  });
});
