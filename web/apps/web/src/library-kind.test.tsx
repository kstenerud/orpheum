// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { FilmsIcon, LibrariesIcon, OtherVideosIcon, SeriesIcon } from "./icons.tsx";
import { libraryKindIcon } from "./library-kind.tsx";

// D722: each library is shown in the Libraries drop-down by its kind's icon.
describe("a library's kind's icon (D722)", () => {
  it.each([
    ["film", FilmsIcon],
    ["series", SeriesIcon],
    ["other", OtherVideosIcon],
  ] as const)("shows a %s library by its kind's own icon", (kind, icon) => {
    expect(libraryKindIcon(kind)).toBe(icon);
  });

  it("shows a kind this client does not know by the libraries' own icon, never another kind's", () => {
    expect(libraryKindIcon("concerts")).toBe(LibrariesIcon);
  });
});
