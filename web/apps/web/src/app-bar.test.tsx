// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { signedInMarkupAt } from "./test-app.tsx";

// Every page of the shell. Each is a test of its own: the whole app drawn fourteen times in one
// test outran the 15 s a test has on a loaded machine (the pre-commit spot, 2026-12-19).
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
];

describe("the bar of what plays draws on every page of the shell but a Play page, its code come after the page's (D752 §2, D913 §2)", () => {
  for (const path of pages) {
    it(`at ${path}`, async () => {
      expect(await signedInMarkupAt(<App />, path)).toContain('class="now-playing');
    });
  }

  it("draws none at /play/4, whose player holds what it showed", async () => {
    expect(await signedInMarkupAt(<App />, "/play/4")).not.toContain('class="now-playing');
  });
});
