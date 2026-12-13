// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { StatusTray } from "./status-tray.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** Whether the tray's sign labelled label is lit, or undefined where there is none. */
function isLit(label: string): boolean | undefined {
  return mounted?.container
    .querySelector(`.status-tray :is(button, [role=button])[aria-label="${label}"]`)
    ?.classList.contains("icon-button--running");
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
it("unlights Cast's sign once a page put away and shown again hears that the cast it sent is over", async () => {
  const server = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <StatusTray isAdmin={false} canHostWatchTogether />
      </LiveProvider>,
      { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket },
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
  expect(isLit("Casting to Fire TV, ready")).toBe(true);
  await pageEvent("pagehide", false); // the phone locked
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange")); // unlocked: the page visible again
    await Promise.resolve();
  });
  await pageEvent("pageshow", false);
  expect(server.openedCount()).toBe(2);
  await server.accept();
  await server.say({ type: "sending" });
  expect(isLit("Cast to a device")).toBe(false);
});
