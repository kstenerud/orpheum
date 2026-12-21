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
  // The discovery locates the link's core (D776 §9); nothing else answers.
  const located = { coreId: "k7xq2", bootstrapToken: "a-bootstrap-token", iceServers: [] };
  vi.stubGlobal("fetch", async (url: RequestInfo | URL) => {
    const address = url instanceof Request ? url.url : url.toString();
    return await Promise.resolve(
      address.endsWith("/locate")
        ? Response.json(located, { status: 200 })
        : Response.json({}, { status: 404 }),
    );
  });
  const fingerprint = "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";
  localStorage.setItem(
    "orpheum.loader.core",
    JSON.stringify({ coreId: "m4pz9", fingerprint, realm: "" }),
  );
  localStorage.setItem("orpheum.core.m4pz9.token", "the other core's");
  localStorage.setItem("orpheum.core.k7xq2.token", "the linked core's");
  window.history.replaceState(null, "", "/t#0123456789abcdefghjkmnpqrstvw");
});

import "./loader-main.tsx";

it("runs as the linked core's client origin, forgetting the core it held before (D603)", async () => {
  // The link's core is known once the discovery locates it, so the binding waits for that answer
  // (flakes.md F9: polled for, never a fixed number of turns).
  await vi.waitFor(() => {
    expect(localStorage.getItem("orpheum.core.m4pz9.token")).toBeNull();
  });
  // As the loader's own origin, the page would forget every core's credentials.
  expect(localStorage.getItem("orpheum.core.k7xq2.token")).toBe("the linked core's");
  // The start goes on to draw the client's page: the test ends only once it has, so no render lands
  // after the file's environment is gone (flakes.md F9).
  await vi.waitFor(
    () => {
      expect(document.getElementById("root")?.childElementCount).toBeGreaterThan(0);
    },
    { timeout: 5000 },
  );
});
