// @vitest-environment happy-dom
// @vitest-environment-options { "url": "https://loader.example/" }
// SPDX-License-Identifier: MPL-2.0

import { expect, it, vi } from "vitest";

vi.hoisted(() => {
  // The loader's entry mounts on import: its page at its own origin, as a discovery serves it,
  // comes first.
  const meta = (name: string, content: string): void => {
    const element = document.createElement("meta");
    element.name = name;
    element.content = content;
    document.head.append(element);
  };
  meta("orpheum-discovery-client-api", "https://api.discovery.example/client/v1");
  meta("orpheum-client-origins", "https://{core}.client.example");
  meta("orpheum-loader-origin", "https://loader.example");
  // The posters a row a release before D783 kept under the key's old name, on a computer's
  // 1920-pixel screen.
  localStorage.setItem("orpheum.postersARow", "12");
  vi.stubGlobal("screen", { width: 1920, height: 1080 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  Reflect.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller: null, getRegistrations: async () => await Promise.resolve([]) },
  });
  vi.stubGlobal("fetch", async () => await Promise.resolve(Response.json({}, { status: 404 })));
});

import "./loader-main.tsx";

it("draws its pages at the posters a row kept under the key's old name, and keeps it under the new (D783 §5)", () => {
  // Twelve across 1920 less a 2rem margin, the navigation's 4.75rem rail, a 4rem gutter and eleven
  // 0.75rem gaps.
  expect(document.documentElement.style.getPropertyValue("--poster-width")).toBe("134px");
  expect(localStorage.getItem("orpheum.magnification.postersARow")).toBe("12");
  expect(localStorage.getItem("orpheum.postersARow")).toBeNull();
});
