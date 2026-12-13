// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk";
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
  // The magnification this device's person chose (magnification.ts, the owner, 2026-12-12).
  localStorage.setItem("orpheum.magnification", "125");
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

it("draws its pages at the magnification chosen on this device, and keeps the choice (the owner, 2026-12-12)", () => {
  expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("1.25");
  // The page at the loader's own origin has removed every key it does not own by now.
  expect(localStorage.getItem("orpheum.magnification")).toBe("125");
});
