// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CastChannel } from "./cast-sdk.ts";
import { LocalDevicesShown } from "./test-local-devices.tsx";
import {
  createCastVersionStops,
  tellsOfCoreVersionStop,
  tellsOfVersionStop,
} from "./cast-version-stop.ts";
import { LiveProvider } from "./live.tsx";
import { startAt } from "./router.ts";
import { buttonWithText, click, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { chromeHints, givenCastSdk, givenHints, underTheLoader } from "./test-google-cast.ts";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

const castingStopped = "Casting stopped. Cast again.";
const versionsDiffer =
  "This page and the server are different versions, and one of them needs updating.";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  Reflect.deleteProperty(navigator, "userAgentData");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Presses the Cast menu's Chromecast, and has the device answer said to its grant: the menu. */
async function chromecastAnswering(said: unknown): Promise<HTMLElement> {
  const server = fakeTogetherServer();
  const services = underTheLoader({ "GET /me/local-devices": [200, { devices: [] }] }, [], server);
  givenHints(chromeHints);
  const device = givenCastSdk(vi.stubGlobal);
  vi.spyOn(console, "error").mockImplementation(() => undefined); // the failure, said
  mounted = await mount(
    withServices(
      <LiveProvider>
        <LocalDevicesShown film={() => ({ fileId: 4, start: startAt(0) })} />
      </LiveProvider>,
      services,
    ),
  );
  await server.accept();
  await server.say({ type: "devices", deviceIds: [1] });
  await settleUntil(
    () => buttonWithText(mounted?.container ?? document.body, "Find Chromecast…") !== undefined,
  );
  await click(buttonWithText(mounted.container, "Find Chromecast…"));
  await settleUntil(() => device.sent.length === 1);
  await act(async () => {
    device.say(said);
    await Promise.resolve();
  });
  return mounted.container;
}

describe("a Chromecast whose receiver the core refuses for its version (D675 §9)", () => {
  it("says casting stopped, to cast again, as its receiver says so before it is ready", async () => {
    const menu = await chromecastAnswering({
      type: "failed",
      reason: "refused",
      code: "versionMismatch",
    });
    await settleUntil(() => menu.textContent.includes(castingStopped));
    expect(menu.textContent).not.toContain("could not take the cast");
  });

  it("reads a code it does not know as a plain failure, as before", async () => {
    const menu = await chromecastAnswering({ type: "failed", reason: "r", code: "somethingNew" });
    await settleUntil(() => menu.textContent.includes("could not take the cast"));
    expect(menu.textContent).not.toContain(castingStopped);
  });
});

describe("a cast its receiver ends for its version once ready (D675 §9)", () => {
  /** A Cast session's channel whose receiver says what it is given. */
  function channelSaying(): { readonly channel: CastChannel; readonly say: (m: unknown) => void } {
    const listeners: ((message: unknown) => void)[] = [];
    const channel: CastChannel = {
      receiverName: "Living room TV",
      send: () => Promise.resolve(),
      onMessage: (listener: (message: unknown) => void) => {
        listeners.push(listener);
      },
      onEnded: () => undefined,
      finish: () => undefined,
    } as unknown as CastChannel;
    return {
      channel,
      say: (message) => {
        for (const listener of listeners) {
          listener(message);
        }
      },
    };
  }

  it("says casting stopped the first time on the page, and that the versions differ when refused again", () => {
    const told: string[] = [];
    const stops = createCastVersionStops();
    const first = channelSaying();
    tellsOfVersionStop(first.channel, { stops, tell: (words) => told.push(words) });
    first.say({ type: "failed", reason: "r", code: "versionMismatch" });
    const again = channelSaying();
    tellsOfVersionStop(again.channel, { stops, tell: (words) => told.push(words) });
    again.say({ type: "failed", reason: "r", code: "versionMismatch" });
    expect(told).toEqual([castingStopped, versionsDiffer]);
  });

  // The device walk of 2026-12-11: the core's end and the receiver's word both tell of one stop.
  it("says casting stopped once for a cast whose stop both the core and its receiver tell, whichever comes first", () => {
    const told: string[] = [];
    const stops = createCastVersionStops();
    const tell = (words: string): number => told.push(words);
    const first = channelSaying();
    tellsOfVersionStop(first.channel, { stops, tell, castId: 1 });
    tellsOfCoreVersionStop(1, { stops, tell });
    first.say({ type: "failed", reason: "r", code: "versionMismatch" });
    expect(told).toEqual([castingStopped]);
    const again = channelSaying();
    tellsOfVersionStop(again.channel, { stops, tell, castId: 2 });
    again.say({ type: "failed", reason: "r", code: "versionMismatch" });
    tellsOfCoreVersionStop(2, { stops, tell });
    expect(told).toEqual([castingStopped, versionsDiffer]);
  });

  it("says nothing of a failure with no code, or one it does not know: the cast ends as a plain end", () => {
    const told: string[] = [];
    const { channel, say } = channelSaying();
    tellsOfVersionStop(channel, { stops: createCastVersionStops(), tell: (w) => told.push(w) });
    say({ type: "failed", reason: "r" });
    say({ type: "failed", reason: "r", code: "somethingNew" });
    expect(told).toEqual([]);
  });
});
