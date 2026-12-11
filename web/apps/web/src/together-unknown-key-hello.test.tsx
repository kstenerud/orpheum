// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNavigation } from "./navigation.ts";
import { watchForNewerClient, type NewerClient } from "./newer-client.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { buttonWithText, click, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { TogetherViewer } from "./together-viewer.tsx";

const membership = JSON.stringify({ sessionId: 1, credential: "viewer-credential" });

const olderPage = "This page is older than the server; reload it.";
const faultHere =
  "Watch Together could not connect: a fault in this page, which has been reported.";

const refused = {
  type: "error",
  error: { code: "unknownKey", message: "m" },
  ends: true,
  key: "canSetRat",
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
  vi.spyOn(console, "error").mockImplementation(() => undefined); // the key, reported
});

afterEach(() => {
  watchForNewerClient(undefined);
  vi.restoreAllMocks();
});

/** A page running index-NOW.js, whose server, asked whether it serves a newer client, answers so. */
function pageAsked(isNewerServed: boolean | undefined): NewerClient {
  return {
    ownScript: "index-NOW.js",
    isServed: () => Promise.resolve(isNewerServed),
    isLeftOutByWorker: () => Promise.resolve(false),
    storage: () => window.sessionStorage,
    reload: () => undefined,
  };
}

/**
 * A guest by link alone, back in their session on a page loaded (again), whose hello the server
 * refuses for a key: the page, and how many times it reloaded.
 */
async function guestRefusedAKey(): Promise<{
  readonly mounted: Mounted;
  readonly reloads: () => number;
}> {
  const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
  window.localStorage.setItem("orpheum.together.viewer", membership);
  const server = fakeTogetherServer();
  const services = {
    ...servedBy({ "GET /me/together": [200, { sessions: [] }] }, [], undefined),
    navigation: createNavigation(fakePlace("/together")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(withServices(<TogetherViewer />, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(refused);
  return { mounted, reloads: () => reload.mock.calls.length };
}

// D672: a hello refused for a key is asked about before the page reloads, and a page of the client
// served says so and reloads nothing.
describe("a page whose Watch Together hello the core refuses for a key (D672)", () => {
  it("older than the client served, reloads once as for another version; refused again, says the page is older", async () => {
    watchForNewerClient(pageAsked(true));
    const first = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(first.reloads()).toBe(1);
    });
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    first.mounted.unmount();
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const again = await guestRefusedAKey(); // the page after the reload, in the same tab
    await vi.waitFor(() => {
      expect(again.mounted.container.textContent).toContain(olderPage);
    });
    expect(again.reloads()).toBe(0);
    again.mounted.unmount();
  });

  it("where the server could not be asked which client it serves, reloads once as for another version", async () => {
    watchForNewerClient(pageAsked(undefined));
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(reloads()).toBe(1);
    });
    mounted.unmount();
  });

  it("on the page of the client served, reloads nothing and says a fault in the page, reported", async () => {
    watchForNewerClient(pageAsked(false));
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(mounted.container.textContent).toContain(faultHere);
    });
    expect(mounted.container.textContent).not.toContain(olderPage);
    expect(reloads()).toBe(0);
    expect(window.sessionStorage.getItem("orpheum.together.reloadedForVersion")).toBeNull();
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    mounted.unmount();
  });

  it("on a development page, which never reloads, says a fault in the page, reported", async () => {
    watchForNewerClient(undefined);
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(mounted.container.textContent).toContain(faultHere);
    });
    expect(reloads()).toBe(0);
    mounted.unmount();
  });
});
