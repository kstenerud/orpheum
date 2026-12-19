// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { heldUntilTakenDown, takeDownLeftMounts } from "./test-mounts.ts";

describe("the trees a test left up", () => {
  it("are each taken down once, and a tree its test took down is not taken down again", () => {
    const takenDown: string[] = [];
    const first = heldUntilTakenDown(() => takenDown.push("first"));
    heldUntilTakenDown(() => takenDown.push("second"));
    first();
    takeDownLeftMounts();
    takeDownLeftMounts();
    expect(takenDown).toEqual(["first", "second"]);
  });

  it("are all taken down when one throws, and the first thrown fails the test", () => {
    const takenDown: string[] = [];
    heldUntilTakenDown(() => {
      throw new Error("a request no stand-in answered");
    });
    heldUntilTakenDown(() => {
      throw new Error("a later one");
    });
    heldUntilTakenDown(() => takenDown.push("last"));
    expect(() => {
      takeDownLeftMounts();
    }).toThrow("a request no stand-in answered");
    expect(takenDown).toEqual(["last"]);
  });
});
