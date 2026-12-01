// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { expect, it, vi } from "vitest";

// The loader's page at a household's own discovery, which names one client origin, its own (D603),
// opened by a link to its core while another core's credentials are kept here.
vi.hoisted(() => {
  const meta = (name: string, content: string): void => {
    const element = document.createElement("meta");
    element.name = name;
    element.content = content;
    document.head.append(element);
  };
  meta("orpheum-discovery-client-api", `${window.location.origin}/client/v1`);
  meta("orpheum-client-origins", window.location.origin);
  meta("orpheum-loader-origin", window.location.origin);
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  Reflect.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller: null, getRegistrations: async () => await Promise.resolve([]) },
  });
  vi.stubGlobal("fetch", async () => await Promise.resolve(Response.json({}, { status: 404 })));
  const fingerprint = "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";
  localStorage.setItem(
    "orpheum.loader.core",
    JSON.stringify({ coreId: "m4pz9", fingerprint, realm: "" }),
  );
  localStorage.setItem("orpheum.core.m4pz9.token", "the other core's");
  localStorage.setItem("orpheum.core.k7xq2.token", "the linked core's");
  window.location.hash = `#k7xq2.a-secret.${fingerprint}`;
});

import "./loader-main.tsx";

it("runs as the linked core's client origin, forgetting the core it held before (D603)", () => {
  // As the loader's own origin, the page would forget every core's credentials.
  expect(localStorage.getItem("orpheum.core.k7xq2.token")).toBe("the linked core's");
  expect(localStorage.getItem("orpheum.core.m4pz9.token")).toBeNull();
});
