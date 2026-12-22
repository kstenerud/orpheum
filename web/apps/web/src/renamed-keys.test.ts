// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { beforeEach, expect, it } from "vitest";

import { isClientKey, removeLeftOverKeys } from "./client-keys.ts";
import { renamedKeys } from "./renamed-keys.ts";
import { createSession } from "./session.ts";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

it("keeps every renamed key's value under its new name through a start's clearing, and removes the old (D783 §5)", () => {
  for (const { from, convert } of renamedKeys) {
    localStorage.setItem(from, convert === undefined ? "1" : "true");
  }
  removeLeftOverKeys([localStorage]);
  for (const { from, to } of renamedKeys) {
    expect(localStorage.getItem(to), to).toBe("1");
    expect(localStorage.getItem(from), from).toBeNull();
  }
});

it("moves a tab's keys too", () => {
  sessionStorage.setItem("orpheum.reloadedFrom", '{"from":"index-OLD.js","reasons":[]}');
  removeLeftOverKeys([localStorage, sessionStorage]);
  expect(sessionStorage.getItem("orpheum.main.reloadedFrom")).toBe(
    '{"from":"index-OLD.js","reasons":[]}',
  );
});

it("keeps a session signed in before its keys were renamed signed in", () => {
  localStorage.setItem("orpheum.session", "a-token");
  localStorage.setItem("orpheum.deviceId", "7");
  localStorage.setItem("orpheum.kind", "person");
  removeLeftOverKeys([localStorage]);
  const session = createSession(localStorage);
  expect(session.token()).toBe("a-token");
  expect(localStorage.getItem("orpheum.session.deviceId")).toBe("7");
  expect(localStorage.getItem("orpheum.session.kind")).toBe("person");
});

it("writes a boolean once kept as true as 1, and drops a value it never held", () => {
  localStorage.setItem("orpheum.settings.advancedShown", "true");
  removeLeftOverKeys([localStorage]);
  expect(localStorage.getItem("orpheum.settings.isAdvancedShown")).toBe("1");
  localStorage.setItem("orpheum.settings.advancedShown", "false");
  localStorage.removeItem("orpheum.settings.isAdvancedShown");
  removeLeftOverKeys([localStorage]);
  expect(localStorage.getItem("orpheum.settings.isAdvancedShown")).toBeNull();
  expect(localStorage.getItem("orpheum.settings.advancedShown")).toBeNull();
});

it("leaves a value kept under the new name as it is, and removes the old", () => {
  localStorage.setItem("orpheum.postersARow", "12");
  localStorage.setItem("orpheum.magnification.postersARow", "6");
  removeLeftOverKeys([localStorage]);
  expect(localStorage.getItem("orpheum.magnification.postersARow")).toBe("6");
  expect(localStorage.getItem("orpheum.postersARow")).toBeNull();
});

it("names each new key in the registry and no old one, so the old is cleared and the new kept", () => {
  for (const { from, to } of renamedKeys) {
    expect(isClientKey(to), to).toBe(true);
    expect(isClientKey(from), from).toBe(false);
  }
});
