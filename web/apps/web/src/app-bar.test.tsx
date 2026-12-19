// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { signedInMarkupAt } from "./test-app.tsx";

describe("the bar of what plays", () => {
  it("draws on every page of the shell, its code come after the page's (D752 §2)", async () => {
    const pages = [
      "/",
      "/about",
      "/browse",
      "/libraries",
      "/libraries/3",
      "/libraries/3/files",
      "/identify",
      "/jobs",
      "/system",
      "/remote-access",
      "/privacy",
      "/title/4",
      "/series/5",
      "/play/4",
    ];
    const without: string[] = [];
    for (const path of pages) {
      if (!(await signedInMarkupAt(<App />, path)).includes('class="now-playing')) {
        without.push(path);
      }
    }
    expect(without).toEqual([]);
  });
});
