// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { StatusTray } from "./status-tray.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer } from "./test-together.ts";

// VQ477: the tray's Cast sign stayed full blue on what the server last said while the live connection
// was down, a cast perhaps long over; now it is drawn faint and named as last heard until the server
// says it again on the connection up now.

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const ready = {
  castId: 5,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 0,
  itemName: "",
  durationMs: 0,
  isAccepted: true,
};

const casting = "Casting to Fire TV, ready";
const castingAsLastHeard = "Casting to Fire TV, ready, as last heard: reconnecting to the server";

/** The tray's Cast sign: its name and its look, lit (blue), faint (as last heard), or plain. */
function castSign(): { readonly name: string | null; readonly look: string } {
  const button = [
    ...(mounted?.container.querySelectorAll(".status-tray :is(button, [role=button])") ?? []),
  ].at(-1);
  const classes = button?.classList;
  let look = "plain";
  if (classes?.contains("icon-button--as-last-heard") === true) {
    look = "faint";
  } else if (classes?.contains("icon-button--running") === true) {
    look = "lit";
  }
  return { name: button?.getAttribute("aria-label") ?? null, look };
}

/** The window's page event of type, not persisted, and its renders. */
function pageEvent(type: "pagehide" | "pageshow"): Promise<void> {
  return act(async () => {
    window.dispatchEvent(Object.assign(new Event(type), { persisted: false }));
    await Promise.resolve();
  });
}

/** The tray on a page whose live connection opened; the fake server. */
async function trayMounted(): Promise<FakeTogetherServer> {
  const server = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <StatusTray isAdmin={false} canHostWatchTogether={false} />
      </LiveProvider>,
      { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket },
    ),
  );
  return server;
}

/** The tray on a page whose live connection the server has told the devices and the cast it sends. */
async function trayCasting(): Promise<FakeTogetherServer> {
  const server = await trayMounted();
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1, 2] });
  await server.say({ type: "sending", sending: ready });
  expect(castSign()).toEqual({ name: casting, look: "lit" });
  return server;
}

/** The page put away, its live connection closed, and shown again, a new socket opening. */
async function putAwayAndShownAgain(server: FakeTogetherServer): Promise<void> {
  await pageEvent("pagehide");
  expect(castSign()).toEqual({ name: castingAsLastHeard, look: "faint" });
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
  });
  await pageEvent("pageshow");
  expect(server.openedCount()).toBe(2);
  await server.accept();
  // The server says the devices a moment before what this device sends: the cast is not yet its word.
  await server.say({ type: "devices", deviceIds: [1, 2] });
  expect(castSign()).toEqual({ name: castingAsLastHeard, look: "faint" });
}

it("draws Cast's sign faint, named as last heard, while the connection is down, and lit again once the server says the cast goes on", async () => {
  const server = await trayCasting();
  await putAwayAndShownAgain(server);
  await server.say({ type: "sending", sending: ready });
  expect(castSign()).toEqual({ name: casting, look: "lit" });
});

it("unlights Cast's sign once the server, connected again, says the cast it was faint for is over", async () => {
  const server = await trayCasting();
  await putAwayAndShownAgain(server);
  await server.say({ type: "sending" });
  expect(castSign()).toEqual({ name: "Cast to a device", look: "plain" });
});

it("never draws Cast's sign faint on a page loaded before the server has said anything", async () => {
  const server = await trayMounted();
  expect(castSign()).toEqual({ name: "Cast to a device", look: "plain" });
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1, 2] });
  expect(castSign()).toEqual({ name: "Cast to a device", look: "plain" });
  await server.say({ type: "sending", sending: ready });
  expect(castSign()).toEqual({ name: casting, look: "lit" });
});
