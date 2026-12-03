// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { expect, it, vi } from "vitest";

/** Where the loader's page sent the browser. */
const { movedTo } = vi.hoisted(() => {
  // The loader's entry mounts on import: its page, opened over plain http, comes first.
  const meta = (name: string, content: string): void => {
    const element = document.createElement("meta");
    element.name = name;
    element.content = content;
    document.head.append(element);
  };
  meta("orpheum-discovery-client-api", "https://api.discovery.example/client/v1");
  meta("orpheum-client-origins", "https://{core}.client.example");
  meta("orpheum-loader-origin", "https://loader.example");
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  // A page on plain http: not secure, and so with no service worker at all.
  vi.stubGlobal("isSecureContext", false);
  Reflect.deleteProperty(navigator, "serviceWorker");
  const moves: string[] = [];
  vi.stubGlobal("location", {
    href: "http://loader.example/join#k=1",
    origin: "http://loader.example",
    protocol: "http:",
    hostname: "loader.example",
    pathname: "/join",
    hash: "#k=1",
    search: "",
    replace: (address: string) => {
      moves.push(address);
    },
  });
  return { movedTo: moves };
});

import "./loader-main.tsx";

it("moves a loader's page opened over plain http to https, and starts nothing there", async () => {
  await vi.waitFor(() => {
    expect(movedTo).toEqual(["https://loader.example/join#k=1"]);
  });
  expect(document.getElementById("root")?.textContent).toBe("");
});
