// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { receiverClaims } from "./receiver-name.ts";

describe("receiverClaims", () => {
  it("names the receiver's codebase and its page's build, said in each hello (D675 §6)", () => {
    const page = new DOMParser().parseFromString(
      '<html><head><meta name="orpheum-build" content="v0.9.1"></head><body></body></html>',
      "text/html",
    );
    expect(receiverClaims(page)).toEqual({ name: "orpheum-cast", release: "v0.9.1" });
  });
});
