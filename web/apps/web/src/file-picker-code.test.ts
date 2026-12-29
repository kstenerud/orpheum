// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { chainTo, loadedAtStart, sources } from "./test-imports.ts";

// The file picker took a library's page from 400 to 411 kB, every person who opens the page paying
// for a dialog only an admin adding or moving a folder opens (2026-12-29). It loads as it is first
// opened, or pointed at, as the session sheet does (file-picker-code.tsx).
describe("what a library's pages load before they draw", () => {
  it("is not the file picker, which loads as it first opens", () => {
    // Saying a folder moved opens the picker at once (file-picker.md §5), so it draws the picker's
    // shell itself, not its opener.
    for (const [page, shell] of [
      ["./library-manage.tsx", "./file-picker-opener.tsx"],
      ["./repoint-root.tsx", "./file-picker-code.tsx"],
      ["./add-root.tsx", "./file-picker-opener.tsx"],
    ] as const) {
      const loadedBy = loadedAtStart(page);
      expect(loadedBy.has(shell)).toBe(true);
      expect(loadedBy.has("./file-picker.tsx") ? chainTo(loadedBy, "./file-picker.tsx") : "").toBe(
        "",
      );
    }
    expect(sources["./file-picker-code.tsx"]).toContain('import("./file-picker.tsx")');
  });
});
