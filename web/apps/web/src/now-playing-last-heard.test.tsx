// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer } from "./test-together.ts";

// VQ477: the tray's Cast sign stayed full blue on what the server last said while the live connection
// was down, a cast perhaps long over; it was drawn faint and named as last heard until the server said
// it again on the connection up now. The sign of a cast on is the bar's now (D722 §6), drawn so there.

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

/** The bar's pill as a test reads it, where it names a cast (D766 §3). */
interface SignRead {
  readonly name: string | null;
  readonly look: "lit" | "faint" | "none";
  readonly said: string | null;
}
const lit: SignRead = { name: "Playing and watching: On Fire TV · Alone", look: "lit", said: null };
const faint: SignRead = {
  ...lit,
  look: "faint",
  said: "As last heard: reconnecting to the server",
};
const none: SignRead = { name: null, look: "none", said: null };

/**
 * The bar's pill as it names a cast: its name, its look, lit or faint (as last heard), and what it
 * says of it; none while it names this device, or with no bar.
 */
function castSign(): SignRead {
  const chip = mounted?.container.querySelector(
    '.now-playing .session-chip[aria-label^="Playing and watching: "]',
  );
  const name = chip?.getAttribute("aria-label") ?? null;
  if (
    chip === null ||
    chip === undefined ||
    name === "Playing and watching: On This device · Alone"
  ) {
    return none;
  }
  return {
    name,
    look: chip.classList.contains("session-chip--as-last-heard") ? "faint" : "lit",
    said: chip.getAttribute("title"),
  };
}

/** The window's page event of type, not persisted, and its renders. */
function pageEvent(type: "pagehide" | "pageshow"): Promise<void> {
  return act(async () => {
    window.dispatchEvent(Object.assign(new Event(type), { persisted: false }));
    await Promise.resolve();
  });
}

/** The bar's place on a page whose live connection opened; the fake server of that connection. */
async function trayMounted(): Promise<FakeTogetherServer> {
  const server = fakeTogetherServer();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <NowPlayingPlace form="rail" hasLastPlayed={false} />
      </LiveProvider>,
      {
        ...servedBy({ "GET /me/casts": [200, { casts: [] }] }, [], "token"),
        openTogetherSocket: server.openSocket,
      },
    ),
  );
  return server;
}

/** The bar on a page whose live connection the server has told the devices and the cast it sends. */
async function trayCasting(): Promise<FakeTogetherServer> {
  const server = await trayMounted();
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1, 2] });
  await server.say({ type: "sending", sending: ready });
  await settleUntil(() => castSign() !== none); // the bar's code loaded
  expect(castSign()).toEqual(lit);
  return server;
}

/** The page put away, its live connection closed, and shown again, a new socket opening. */
async function putAwayAndShownAgain(server: FakeTogetherServer): Promise<void> {
  await pageEvent("pagehide");
  expect(castSign()).toEqual(faint);
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
  });
  await pageEvent("pageshow");
  expect(server.openedCount()).toBe(2);
  await server.accept();
  // The server says the devices a moment before what this device sends: the cast is not yet its word.
  await server.say({ type: "devices", deviceIds: [1, 2] });
  expect(castSign()).toEqual(faint);
}

it("draws the bar's sign of the cast faint, saying as last heard, while the connection is down, and lit again once the server says the cast goes on", async () => {
  const server = await trayCasting();
  await putAwayAndShownAgain(server);
  await server.say({ type: "sending", sending: ready });
  expect(castSign()).toEqual(lit);
});

it("turns the bar's pill back to this device once the server, connected again, says the cast it was faint for is over", async () => {
  const server = await trayCasting();
  await putAwayAndShownAgain(server);
  await server.say({ type: "sending" });
  expect(castSign()).toEqual(none);
});

it("never draws the cast's sign faint on a page loaded before the server has said anything", async () => {
  const server = await trayMounted();
  expect(castSign()).toEqual(none);
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1, 2] });
  expect(castSign()).toEqual(none);
  await server.say({ type: "sending", sending: ready });
  expect(castSign()).toEqual(lit);
});
