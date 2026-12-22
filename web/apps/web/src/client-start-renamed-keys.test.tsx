// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterAll, expect, it, vi } from "vitest";

import { startTheClient } from "./client-start.ts";
import { postersARowKey } from "./magnification.ts";

afterAll(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

it("draws the client at the posters a row a release before D783 kept under the key's old name, and keeps it under the new", () => {
  vi.stubGlobal("fetch", async () => await Promise.resolve(Response.json({}, { status: 404 })));
  // A computer's 1920-pixel screen and mouse.
  vi.stubGlobal("screen", { width: 1920, height: 1080 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  localStorage.setItem("orpheum.postersARow", "12");
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  startTheClient({ app: () => <p>the app</p>, startRefused: () => <p>refused</p> });
  // Twelve across 1920 less a 2rem margin, a 4rem gutter and eleven 0.75rem gaps.
  expect(document.documentElement.style.getPropertyValue("--poster-width")).toBe("134px");
  expect(localStorage.getItem(postersARowKey)).toBe("12");
  expect(localStorage.getItem("orpheum.postersARow")).toBeNull();
});
