// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { RosterDevice, RosterMember } from "@orpheum/sdk/together";
import { describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import { isOwnLinkPoor, personStatusOf, personStatusText } from "./person-status.ts";

/** Gran, with devices attached and lost since lostAtMs where given. */
function gran(devices: readonly RosterDevice[], lostAtMs?: number): RosterMember {
  return { id: 2, name: "Gran", joinOrder: 1, isHost: false, devices, lostAtMs };
}

const phone: RosterDevice = { id: 8, role: "both", isBuffering: false };
const tv: RosterDevice = { id: 9, role: "video", isBuffering: false, isCastee: true };

/** Gran's status in words at nowMs, the group playing unless isPaused. */
function words(member: RosterMember, nowMs = 0, isPaused = false): string | undefined {
  return personStatusText(i18n.t, personStatusOf(member, isPaused), nowMs);
}

describe("a person's status in words (D867 §1, §12)", () => {
  it("says what their player does, the group's pause as Paused", () => {
    expect(words(gran([phone]))).toBe("Here");
    expect(words(gran([{ ...phone, status: "watching" }]))).toBe("Watching");
    expect(words(gran([{ ...phone, status: "watching" }]), 0, true)).toBe("Paused");
    expect(words(gran([{ ...phone, status: "loading" }]))).toBe("Loading");
    expect(words(gran([{ ...phone, status: "buffering" }]))).toBe("Catching up");
  });

  it("says their connection was lost, and for how many minutes, once no device of their own is left", () => {
    expect(words(gran([], 0), 3 * 60_000 + 5_000)).toBe("Connection lost · 3 min");
    expect(words(gran([tv], 0), 3 * 60_000)).toBe("Connection lost · 3 min");
    expect(words(gran([]))).toBeUndefined();
  });

  it("follows their own device, a castee never counting, though their castee's film is theirs", () => {
    expect(words(gran([{ ...tv, status: "watching" }, phone]))).toBe("Watching");
    expect(
      words(
        gran([
          { ...tv, status: "loading" },
          { ...phone, status: "watching" },
        ]),
      ),
    ).toBe("Watching");
    expect(isOwnLinkPoor(gran([{ ...tv, isLinkPoor: true }, phone]))).toBe(false);
    expect(isOwnLinkPoor(gran([tv, { ...phone, isLinkPoor: true }]))).toBe(true);
  });
});
