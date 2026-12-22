// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { beforeEach, expect, it, vi } from "vitest";

import { isClientKey, removeLeftOverKeys } from "./client-keys.ts";
import { households } from "./loader-households.ts";
import { moveRenamedKeys, moveRenamedKeysAtLoaderOrigin, renamedKeys } from "./renamed-keys.ts";
import { createSession } from "./session.ts";
import { exportingFunction, loadPart, loadRole, type PartLoadParts } from "./part-load.ts";
import { wantsWebrtc } from "./transport-wanted.ts";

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

it("keeps the households a loader kept before the rename, each last used when it was (naming.md §3)", () => {
  const kept = [
    { coreId: "k7xq2", fingerprint: "f1", realm: "nas", name: "Home", lastUsedAt: 2_000 },
    { coreId: "m3dz9", fingerprint: "f2", realm: "", name: "", lastUsedAt: 5_000 },
  ];
  localStorage.setItem("orpheum.loader.households", JSON.stringify(kept));
  moveRenamedKeys([localStorage]);
  expect(households(localStorage).map((each) => [each.coreId, each.lastUsedAtMs])).toEqual([
    ["m3dz9", 5_000],
    ["k7xq2", 2_000],
  ]);
  // The older name stays beside the new for one release, for a discovery rolled back to a loader
  // before D783 (loader-households.ts keep).
  const written: unknown = JSON.parse(localStorage.getItem("orpheum.loader.households") ?? "");
  expect(written).toEqual([
    {
      coreId: "k7xq2",
      fingerprint: "f1",
      realm: "nas",
      name: "Home",
      lastUsedAt: 2_000,
      lastUsedAtMs: 2_000,
    },
    {
      coreId: "m3dz9",
      fingerprint: "f2",
      realm: "",
      name: "",
      lastUsedAt: 5_000,
      lastUsedAtMs: 5_000,
    },
  ]);
});

it("moves nothing the loader's page finds at a client's origin, whose client may be a release that clears the moved keys", () => {
  localStorage.setItem("orpheum.postersARow", "12");
  localStorage.setItem("orpheum.controller.ok", "enter");
  moveRenamedKeysAtLoaderOrigin(
    { origin: "https://k7xq2.client.example", loaderOrigin: "https://app.example" },
    localStorage,
  );
  expect(localStorage.getItem("orpheum.postersARow")).toBe("12");
  expect(localStorage.getItem("orpheum.controller.ok")).toBe("enter");
  expect(localStorage.getItem("orpheum.magnification.postersARow")).toBeNull();
  moveRenamedKeysAtLoaderOrigin(
    { origin: "https://app.example", loaderOrigin: undefined },
    localStorage,
  );
  expect(localStorage.getItem("orpheum.postersARow")).toBe("12");
});

it("moves the renamed keys the loader's page finds at the loader's own origin", () => {
  localStorage.setItem("orpheum.postersARow", "12");
  moveRenamedKeysAtLoaderOrigin(
    { origin: "https://app.example", loaderOrigin: "https://app.example" },
    localStorage,
  );
  expect(localStorage.getItem("orpheum.magnification.postersARow")).toBe("12");
  expect(localStorage.getItem("orpheum.postersARow")).toBeNull();
});

it("leaves households kept under the new field's name, and a list it cannot read, as they are", () => {
  const kept = JSON.stringify([{ coreId: "k7xq2", fingerprint: "f1", lastUsedAtMs: 3 }]);
  localStorage.setItem("orpheum.loader.households", kept);
  moveRenamedKeys([localStorage]);
  expect(localStorage.getItem("orpheum.loader.households")).toBe(kept);
  localStorage.setItem("orpheum.loader.households", "not a list");
  moveRenamedKeys([localStorage]);
  expect(localStorage.getItem("orpheum.loader.households")).toBe("not a list");
});

it("keeps a tab that asked for WebRTC before the rename on it", () => {
  sessionStorage.setItem("orpheum.transport", "webrtc");
  removeLeftOverKeys([localStorage, sessionStorage]);
  expect(wantsWebrtc("", sessionStorage)).toBe(true);
});

it("keeps a tab's steps from before the rename for the next page to read", async () => {
  sessionStorage.setItem("orpheum-steps", JSON.stringify(["12 ms a step kept before"]));
  removeLeftOverKeys([localStorage, sessionStorage]);
  vi.resetModules();
  const { stepsSoFar } = await import("@orpheum/sdk/steps");
  expect(stepsSoFar()).toContain("12 ms a step kept before");
});

/** A page whose reload and waits are counted, its tab the real session storage. */
function pageOfTheTab(): PartLoadParts & { readonly reload: () => void } {
  return {
    tab: sessionStorage,
    reload: vi.fn<() => void>(),
    wait: async () => {
      await Promise.resolve();
    },
    importAt: vi
      .fn<(address: string) => Promise<unknown>>()
      .mockRejectedValue(new TypeError("none")),
    note: { show: () => () => undefined },
  };
}

/** A role's module: what exports its start. */
interface RoleModule {
  readonly start: () => void;
}

/** A load that fails twice and then comes with a role's module. */
function failingTwice(): () => Promise<RoleModule> {
  const failed = new Error("Unable to preload CSS for /assets/a-part.css");
  return vi
    .fn<() => Promise<RoleModule>>()
    .mockRejectedValueOnce(failed)
    .mockRejectedValueOnce(failed)
    .mockResolvedValue({ start: () => undefined });
}

it("reloads no more in a tab that reloaded for a part or a role before the rename", async () => {
  sessionStorage.setItem("orpheum.main.reloadedForPart", "1");
  sessionStorage.setItem("orpheum.main.reloadedForRole", "1");
  removeLeftOverKeys([localStorage, sessionStorage]);

  const forPart = pageOfTheTab();
  await loadPart("client", failingTwice(), forPart);
  expect(forPart.reload).not.toHaveBeenCalled();

  const forRole = pageOfTheTab();
  await loadRole(
    "loader's role",
    { load: failingTwice(), isRole: exportingFunction<RoleModule>("start") },
    forRole,
  );
  expect(forRole.reload).not.toHaveBeenCalled();
});
