// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterAll, expect, it, vi } from "vitest";

import { startTheClient } from "./client-start.ts";
import { displayInsetKey } from "./display-calibration.ts";
import { postersARowKey } from "./magnification.ts";

afterAll(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

it("draws the client at the posters a row and the display calibration chosen on this device from its start, and keeps both (the owner, 2026-12-13, 2026-12-23)", () => {
  vi.stubGlobal("fetch", async () => await Promise.resolve(Response.json({}, { status: 404 })));
  // A computer's 1920-pixel screen and mouse.
  vi.stubGlobal("screen", { width: 1920, height: 1080 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  localStorage.setItem(postersARowKey, "12");
  localStorage.setItem(displayInsetKey, "2.5");
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  startTheClient({ app: () => <p>the app</p>, startRefused: () => <p>refused</p> });
  // Twelve across 1920 less a 2rem margin, a 4rem gutter and eleven 0.75rem gaps.
  expect(document.documentElement.style.getPropertyValue("--poster-width")).toBe("134px");
  // The start removes every key no part of this release keeps, before it draws.
  expect(localStorage.getItem(postersARowKey)).toBe("12");
  expect(document.documentElement.style.getPropertyValue("--display-inset-y")).toBe(
    "calc(2.5 * 1vh)",
  );
  expect(localStorage.getItem(displayInsetKey)).toBe("2.5");
});
