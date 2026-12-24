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
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";

const membership = JSON.stringify({ sessionId: 1, credential: "viewer-credential" });

const faultHere = "Watch Together could not connect. This is a bug, and has been logged.";

const refused = {
  type: "error",
  error: { code: "unknownKey", message: "m" },
  endsConnection: true,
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
  const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(refused);
  return { mounted, reloads: () => reload.mock.calls.length };
}

// D675 §12: the core heard the hello, so it speaks the page's protocol version; a key it does not
// know is a bug in the page, whatever the client served, and nothing is asked of the server.
describe("a page whose Watch Together hello the core refuses for a key (D675 §12)", () => {
  it("even older than the client served, reloads nothing, asks nothing and says the bug, logged", async () => {
    let asked = 0;
    watchForNewerClient({
      ...pageAsked(true),
      isServed: () => {
        asked += 1;
        return Promise.resolve(true);
      },
    });
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(mounted.container.textContent).toContain(faultHere);
    });
    expect(reloads()).toBe(0);
    expect(asked).toBe(0);
    expect(window.sessionStorage.getItem("orpheum.main.reloadedFrom")).toBeNull();
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    mounted.unmount();
  });

  it("on the page of the client served, reloads nothing and says the bug, logged", async () => {
    watchForNewerClient(pageAsked(false));
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(mounted.container.textContent).toContain(faultHere);
    });
    expect(reloads()).toBe(0);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    mounted.unmount();
  });

  it("on a development page, which never reloads, says the bug, logged", async () => {
    watchForNewerClient(undefined);
    const { mounted, reloads } = await guestRefusedAKey();
    await vi.waitFor(() => {
      expect(mounted.container.textContent).toContain(faultHere);
    });
    expect(reloads()).toBe(0);
    mounted.unmount();
  });
});
