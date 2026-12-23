// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk/problem";
import { expect, it, vi } from "vitest";

/** What the loader's page asked of the network, by method and address. */
const { asked } = vi.hoisted(() => {
  // The loader's entry mounts on import: its page, as a discovery serves it, comes first.
  const meta = (name: string, content: string): void => {
    const element = document.createElement("meta");
    element.name = name;
    element.content = content;
    document.head.append(element);
  };
  meta("orpheum-discovery-client-api", "https://api.discovery.example/client/v1");
  meta("orpheum-client-origins", "https://{core}.client.example");
  meta("orpheum-loader-origin", "https://loader.example");
  // The posters a row this device's person chose (magnification.ts, the owner, 2026-12-13), on a
  // computer's 1920-pixel screen.
  localStorage.setItem("orpheum.magnification.postersARow", "12");
  // This device's margins and full-screen height (display-calibration.ts, D814).
  localStorage.setItem("orpheum.display.margins", '{"left":1,"right":0,"top":3,"bottom":5}');
  localStorage.setItem("orpheum.display.fullScreenHeight", "540");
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
  // The loader's origin unregisters a whole client's worker from before it.
  Reflect.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { controller: null, getRegistrations: async () => await Promise.resolve([]) },
  });
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(`${request.method} ${request.url}`);
    return await Promise.resolve(Response.json({}, { status: 404 }));
  });
  return { asked: requests };
});

import "./loader-main.tsx";

it("sends the loader's failures to Connect's client API, as a stranger's (D591 §1)", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    reportFailure(new Error("a failure of the loader's own"), "Orpheum: the loader failed");
  } finally {
    consoleError.mockRestore();
  }
  await vi.waitFor(() => {
    expect(asked).toContain(
      "POST https://api.discovery.example/client/v1/client-problems/stranger",
    );
  });
});

it("draws its pages at the posters a row chosen on this device, and keeps the choice (the owner, 2026-12-13)", () => {
  // Twelve across 1920 less a 2rem margin, the navigation's 4.75rem rail, a 4rem gutter and eleven
  // 0.75rem gaps.
  expect(document.documentElement.style.getPropertyValue("--poster-width")).toBe("134px");
  // The page at the loader's own origin has removed every key it does not own by now.
  expect(localStorage.getItem("orpheum.magnification.postersARow")).toBe("12");
});

it("keeps the margins calibrated on this device, which a computer draws none of (D814)", () => {
  const root = document.documentElement.style;
  // A computer has no set to cut off its edges: its margins are a television's alone (D814 §1).
  expect(root.getPropertyValue("--display-margin-left")).toBe("");
  expect(root.getPropertyValue("--display-margin-top")).toBe("");
  // The page at the loader's own origin has removed every key it does not own by now.
  expect(localStorage.getItem("orpheum.display.margins")).toBe(
    '{"left":1,"right":0,"top":3,"bottom":5}',
  );
  expect(localStorage.getItem("orpheum.display.fullScreenHeight")).toBe("540");
});
