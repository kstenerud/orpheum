// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The name of the bar's sign of the cast, or undefined with no bar. */
function castSign(): string | null | undefined {
  return mounted?.container
    .querySelector(".now-playing .now-playing__sign")
    ?.getAttribute("aria-label");
}

/** The window's page event of type, persisted or not, and its renders. */
function pageEvent(type: "pagehide" | "pageshow", isPersisted: boolean): Promise<void> {
  return act(async () => {
    window.dispatchEvent(Object.assign(new Event(type), { persisted: isPersisted }));
    await Promise.resolve();
  });
}

// The owner, 2026-12-06 (VQ477): a phone casting was locked, the cast ended meanwhile, and once unlocked
// the tray's Cast sign stayed blue until the page was reloaded: the page had been put away with a
// pagehide and handed back with no persisted pageshow, and its live connection waited for one for good.
// The sign of a cast on is the bar's now (D722 §6).
it("takes the cast's bar away once a page put away and shown again hears that the cast it sent is over", async () => {
  const server = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <NowPlayingPlace form="rail" />
      </LiveProvider>,
      {
        ...servedBy({ "GET /me/casts": [200, { casts: [] }] }, [], "token"),
        openTogetherSocket: server.openSocket,
      },
    ),
  );
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1, 2] }); // connected, vouching for what it says
  await server.say({
    type: "sending",
    sending: {
      castId: 5,
      receiverDeviceId: 2,
      receiverName: "Fire TV",
      fileId: 0,
      itemName: "",
      durationMs: 0,
      isAccepted: true,
    },
  });
  await settleUntil(() => castSign() !== undefined); // the bar's code loaded
  expect(castSign()).toBe("Casting to Fire TV: the session card");
  await pageEvent("pagehide", false); // the phone locked
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange")); // unlocked: the page visible again
    await Promise.resolve();
  });
  await pageEvent("pageshow", false);
  expect(server.openedCount()).toBe(2);
  await server.accept();
  await server.say({ type: "sending" });
  expect(castSign()).toBeUndefined();
  expect(mounted.container.querySelector(".now-playing")).toBeNull();
});
