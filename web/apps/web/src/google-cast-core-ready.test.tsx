// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { castAttemptEventsText } from "./cast-attempt-events.ts";
import { CastTargets } from "./cast-to.tsx";
import { LiveProvider } from "./live.tsx";
import { startAt } from "./router.ts";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import {
  chromeHints,
  givenCastSdk,
  givenHints,
  underTheLoader,
  type FakeCastDevice,
} from "./test-google-cast.ts";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer } from "./test-together.ts";

/** A device of the person's, as GET /me/devices lists it. */
const thisLaptop = {
  id: 1,
  name: "Laptop",
  platform: "web",
  addedAt: 0,
  lastUsedAt: 0,
  isSignedIn: true,
  isByCode: false,
  isThisDevice: true,
};

/** The name Chrome's picker shows for the device the fake SDK picks (givenCastSdk). */
const pickedName = "Living room TV";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  Reflect.deleteProperty(navigator, "userAgentData");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A page casting to a Google Cast device, its live connection open: what the test drives. */
interface Casting {
  readonly heard: Heard[];
  readonly server: FakeTogetherServer;
  readonly device: FakeCastDevice;
  readonly container: HTMLElement;
}

/** A page with the Cast menu's Chromecast, its live connection open, the device not yet picked. */
async function aCastingPage(): Promise<Casting> {
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const services = underTheLoader(
    {
      "GET /me/devices": [200, { devices: [thisLaptop] }],
      "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
    },
    heard,
    server,
  );
  givenHints(chromeHints);
  const device = givenCastSdk(vi.stubGlobal);
  mounted = await mount(
    withServices(
      <LiveProvider>
        <CastTargets film={() => ({ fileId: 4, start: startAt(61_000) })} />
      </LiveProvider>,
      services,
    ),
  );
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1] });
  const { container } = mounted;
  await settleUntil(() => buttonWithText(container, "Chromecast or AirPlay…") !== undefined);
  return { heard, server, device, container };
}

/** Picks the Chromecast in the Cast menu and waits until its grant is handed over the Cast channel. */
async function pickTheChromecast(page: Casting): Promise<void> {
  await click(buttonWithText(page.container, "Chromecast or AirPlay…"));
  await settleUntil(() => page.device.sent.length === 1);
}

/** The core's word, on the live connection, that the guest receiver of a name is ready as a device. */
async function coreSaysReady(page: Casting, receiverDeviceId: number, receiverName: string) {
  await act(async () => {
    await page.server.say({ type: "guestReady", guestReady: { receiverDeviceId, receiverName } });
  });
}

/** The casts the page asked the core to start, by the device each went to. */
function castsMadeTo(heard: readonly Heard[]): unknown[] {
  return heard
    .filter((each) => each.methodAndPath === "POST /me/casts")
    .map((each) => bodyField(each, "toDeviceId"));
}

/** Lets what the page would do on a word it heard happen: its promises settle, its request leaves. */
async function letItAct(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("the core's word that a guest receiver is ready (D684 §2)", () => {
  it("starts the cast to the device the core names, the Cast channel silent, and notes the word was the core's", async () => {
    const page = await aCastingPage();
    await pickTheChromecast(page);
    await coreSaysReady(page, 12, pickedName);
    await settleUntil(() => castsMadeTo(page.heard).length > 0);
    expect(castsMadeTo(page.heard)).toEqual([12]);
    expect(castAttemptEventsText()).toContain("heard ready (core)");
  });

  it("still starts the cast on the receiver's ready over the Cast channel, the core saying nothing", async () => {
    const page = await aCastingPage();
    await pickTheChromecast(page);
    await act(async () => {
      page.device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => castsMadeTo(page.heard).length > 0);
    expect(castsMadeTo(page.heard)).toEqual([12]);
  });

  it("takes no word for another receiver, nor one said before this attempt's grant was handed", async () => {
    const page = await aCastingPage();
    // An earlier attempt's receiver, ready only now, before this one's grant left.
    await coreSaysReady(page, 7, pickedName);
    await pickTheChromecast(page);
    // Another tab's receiver, of another name, ready as this one waits.
    await coreSaysReady(page, 8, "Kitchen TV");
    await letItAct();
    expect(castsMadeTo(page.heard)).toEqual([]);
    await act(async () => {
      page.device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => castsMadeTo(page.heard).length > 0);
    expect(castsMadeTo(page.heard)).toEqual([12]);
  });
});
