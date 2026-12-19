// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { firstPageOf } from "./listed-pages-start.ts";

/** A frame's address with room for its list beside a page, its list of pages. */
const withRoom = { isListDrawnAlone: false, isListANote: false };

// The audit of the forms' differences, G5: Admin's and Manage's frames opened their first page by
// two rules written a cycle apart; one now holds for both.
describe("the page a frame's own address opens (D722 §9, D725 §1)", () => {
  it("is Admin's or Manage's first where the list has room beside a page", () => {
    expect([firstPageOf("admin", withRoom), firstPageOf("manage", withRoom)]).toEqual([
      { screen: "needs-attention" },
      { screen: "account" },
    ]);
  });

  it("is none for either where the frame draws its list alone, a phone's", () => {
    const alone = { ...withRoom, isListDrawnAlone: true };
    expect([firstPageOf("admin", alone), firstPageOf("manage", alone)]).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("is none where the list is a note with no page to open, an admin's away from home", () => {
    expect(firstPageOf("admin", { ...withRoom, isListANote: true })).toBeUndefined();
  });

  it("is none at any other screen", () => {
    expect(firstPageOf("account", withRoom)).toBeUndefined();
  });
});
