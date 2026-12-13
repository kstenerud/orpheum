// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterAll, expect, it, vi } from "vitest";

import { startTheClient } from "./client-start.ts";
import { magnificationKey } from "./magnification.ts";

afterAll(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.style.removeProperty("--poster-magnification");
});

it("draws the client at the magnification chosen on this device from its start, and keeps the choice (the owner, 2026-12-12)", () => {
  vi.stubGlobal("fetch", async () => await Promise.resolve(Response.json({}, { status: 404 })));
  localStorage.setItem(magnificationKey, "90");
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  startTheClient({ app: () => <p>the app</p>, startRefused: () => <p>refused</p> });
  expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.9");
  // The start removes every key no part of this release keeps, before it draws.
  expect(localStorage.getItem(magnificationKey)).toBe("90");
});
