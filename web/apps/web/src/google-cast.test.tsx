// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { readFileSync } from "node:fs";
import path from "node:path";

import { apiPrefix, createApi } from "@orpheum/sdk/client";
import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sessionAirPlayGrants } from "./airplay.ts";
import { offerAirPlayHere } from "./airplay-here.ts";
import { startAt } from "./router.ts";
import { castSenderScript, type CastChannel } from "./cast-sdk.ts";
import { isCastSessionLost } from "./cast-session-lost.ts";
import { currentNotice } from "./notice.ts";
import { CastTargets } from "./cast-to.tsx";
import {
  isCastLogTickedKey,
  DebugDrawer,
  DebugToolsContext,
  isCastLogTicked,
} from "./debug-tools.tsx";
import { castReceiverAppIdOf } from "./discovery-page.ts";
import {
  askGuestCastGrantOf,
  askTogetherCastGrantOf,
  guestCastOf,
  openGuestReceiverBy,
  guestCastNamespace,
  isChromeBrowser,
  linkCastSession,
} from "./google-cast.ts";
import { LiveProvider } from "./live.tsx";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { TitleStarts } from "./title-starts.tsx";
import {
  debugPanelIf,
  bodyField,
  buttonWithText,
  click,
  failOnUnexpectedRequests,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import {
  chromeHints,
  givenCastSdk,
  givenHints,
  grant,
  underTheLoader,
} from "./test-google-cast.ts";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

/** The picker's row of the browser's own list (D740 §1). */
const chromecastSearch = "Chromecast…";

/** A device of the person's, as GET /me/devices lists it. */
const thisLaptop = {
  id: 1,
  name: "Laptop",
  platform: "web",
  addedAtMs: 0,
  lastUsedAtMs: 0,
  isSignedIn: true,
  isByCode: false,
  isThisDevice: true,
};

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  Reflect.deleteProperty(navigator, "userAgentData");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("which browsers cast to a Google Cast device (D465 §3)", () => {
  it("is Chrome alone, by its client hints: not Edge, Android's WebView, or a browser giving none", () => {
    expect(isChromeBrowser({ userAgentData: chromeHints })).toBe(true);
    const edge = { brands: [{ brand: "Chromium" }, { brand: "Microsoft Edge" }] };
    expect(isChromeBrowser({ userAgentData: edge })).toBe(false);
    const webView = { brands: [{ brand: "Chromium" }, { brand: "Android WebView" }] };
    expect(isChromeBrowser({ userAgentData: webView })).toBe(false);
    expect(isChromeBrowser({})).toBe(false); // Safari, Firefox, any browser on an iPhone
  });

  it("launches the receiver application the loader's page names, and none on the core's own page (D465 §5)", () => {
    const page = document.implementation.createHTMLDocument("loader");
    expect(castReceiverAppIdOf(page)).toBeUndefined();
    const meta = page.createElement("meta");
    meta.name = "orpheum-cast-receiver-app-id";
    meta.content = "ABCD1234";
    page.head.append(meta);
    expect(castReceiverAppIdOf(page)).toBe("ABCD1234");
  });
});

describe("a grant for one cast to a Google Cast device (D465 §2)", () => {
  it("is asked of the core for the device Chrome's picker named, and is what the core answers", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy({ "POST /me/casts/guest-grants": [201, { grant }] }, heard, "token");
    await expect(askGuestCastGrantOf(api)("Living Room TV")).resolves.toBe(grant);
    expect(heard.map((each) => [each.methodAndPath, each.body])).toEqual([
      ["POST /me/casts/guest-grants", { receiverName: "Living Room TV" }],
    ]);
    failOnUnexpectedRequests();
  });
});

describe("the Cast menu's Chromecast (D465 §3)", () => {
  it("is offered after the devices, behind a separator with a magnifying glass, in Chrome alone", async () => {
    const server = fakeTogetherServer();
    const services = underTheLoader(
      { "GET /me/devices": [200, { devices: [thisLaptop] }] },
      [],
      server,
    );
    givenCastSdk(vi.stubGlobal); // loaded already, so the page's one load is left for the next test to see
    const menu = withServices(
      <LiveProvider>
        <CastTargets film={() => undefined} />
      </LiveProvider>,
      services,
    );
    givenHints(undefined);
    mounted = await mount(menu);
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    await settleUntil(() => mounted?.container.textContent.includes("Any device on") === true);
    expect(buttonWithText(mounted.container, chromecastSearch)).toBeUndefined();
    mounted.unmount();
    givenHints(chromeHints);
    mounted = await mount(menu);
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    const entry = buttonWithText(mounted.container, chromecastSearch);
    expect(entry?.previousElementSibling?.tagName.toLowerCase()).toBe("hr");
    expect(entry?.firstElementChild?.getAttribute("class")).toBe("icon cast-kind cast-kind--find");
  });

  it("is the one row of the browser's own list, Chromecast…, though AirPlay is offered too (D740 §1)", async () => {
    const unoffer = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => false,
      start: () => undefined,
      showControls: () => undefined,
    });
    try {
      const server = fakeTogetherServer();
      const grant = { masterPath: "/g/master.m3u8", expiresAtMs: Date.UTC(2026, 10, 14, 12, 0) };
      const services = underTheLoader(
        {
          "GET /me/devices": [200, { devices: [thisLaptop] }],
          "POST /airplay/grants": [201, grant],
        },
        [],
        server,
      );
      givenCastSdk(vi.stubGlobal);
      givenHints(chromeHints);
      mounted = await mount(
        withServices(
          <LiveProvider>
            <CastTargets film={() => undefined} />
          </LiveProvider>,
          services,
        ),
      );
      await server.accept();
      await server.say({ type: "devices", deviceIds: [1] });
      await settleUntil(() => mounted?.container.textContent.includes("Any device on") === true);
      const buttons = [...mounted.container.querySelectorAll("button")];
      expect(buttons.filter((each) => each.textContent === chromecastSearch)).toHaveLength(1);
    } finally {
      unoffer();
    }
  });

  it("loads Google's sender script only once the Cast menu is first opened (the owner, 2026-11-12)", async () => {
    const server = fakeTogetherServer();
    const services = underTheLoader({ "GET /me/devices": [200, { devices: [] }] }, [], server);
    givenHints(chromeHints);
    const appended: unknown[] = [];
    vi.spyOn(document.head, "append").mockImplementation((...nodes) => {
      appended.push(...nodes); // kept, not added: a test touches no network
    });
    const senderScripts = (): number =>
      appended.filter((node) => node instanceof HTMLScriptElement && node.src === castSenderScript)
        .length;
    const live = (tree: JSX.Element): JSX.Element =>
      withServices(<LiveProvider>{tree}</LiveProvider>, services);
    const page = await mount(
      live(
        <>
          <CastsKeptOnEveryPage />
          <TitleStarts fileId={4} itemId={2} resumeMs={0} />
        </>,
      ),
    );
    await server.accept();
    await server.say({ type: "sending" });
    expect(senderScripts()).toBe(0);
    page.unmount();
    mounted = await mount(live(<CastTargets film={() => undefined} />));
    await settleUntil(() => senderScripts() === 1);
    expect(senderScripts()).toBe(1);
  });

  it("hands the device its grant over the Cast channel alone, casts to the device it becomes, and ends the cast when Chrome ends the session", async () => {
    const heard: Heard[] = [];
    const server = fakeTogetherServer();
    const services = underTheLoader(
      {
        "GET /me/devices": [200, { devices: [thisLaptop] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }],
      },
      heard,
      server,
    );
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    const printed: unknown[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...said: unknown[]) => {
        printed.push(...said);
      });
    }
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
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    expect(services.asked).toEqual(["Living room TV"]);
    expect(device.sent).toEqual([
      [
        guestCastNamespace,
        {
          type: "guest",
          grant,
          reach: {
            clientApi: "https://discovery.example/api",
            coreId: "core-1",
            fingerprint: "fp-1",
            clientOrigin: globalThis.location.origin,
            locator: "locator-1",
          },
        },
      ],
    ]);
    await act(async () => {
      device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
    const made = heard.find((each) => each.methodAndPath === "POST /me/casts");
    expect(made === undefined ? undefined : bodyField(made, "toDeviceId")).toBe(12);
    await settleUntil(
      () => mounted?.container.textContent.includes("Asking Living room TV") === true,
    );
    // The grant went over the namespace and nowhere else: no request, storage or console has it.
    expect(
      JSON.stringify(heard.map((each) => [each.methodAndPath, each.query, each.body])),
    ).not.toContain(grant);
    const stored = [localStorage, sessionStorage].flatMap((storage) =>
      Object.keys(storage).map((key) => `${key}=${storage.getItem(key) ?? ""}`),
    );
    expect(stored.join("\n")).not.toContain(grant);
    expect(printed.map(String).join("\n")).not.toContain(grant);
    await act(async () => {
      device.endFromChrome();
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    const ended = heard.find((each) => each.methodAndPath === "POST /me/casts/9/end");
    expect(ended === undefined ? undefined : bodyField(ended, "reason")).toBe("stopped");
  });

  // The owner, staging, 2026-11-27: Chromecast pressed as the film was still loading, it played on
  // here for the seconds Chrome's picker and the device's launch took, and the TV was handed it
  // paused at its start, where it stood at the press, and stayed black.
  it("casts the film from where it stands as the device is ready, playing on here while Chrome's picker was open, not from where it stood at the press", async () => {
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
    // Still loading at the press: its video stands paused at the film's start.
    const here = { start: startAt(85_403), isPaused: true };
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastTargets film={() => ({ fileId: 4, ...here })} />
        </LiveProvider>,
        services,
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    here.start = startAt(89_477); // it started, and played on as the device launched
    here.isPaused = false;
    await act(async () => {
      device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
    const made = heard.find((each) => each.methodAndPath === "POST /me/casts");
    expect(made?.body).toEqual({ toDeviceId: 12, fileId: 4, positionMs: 89_477 });
  });

  // The owner, staging, 2026-11-25: the Chromecast switched off, the phone's Cast session ended and
  // the page ended the cast as the person's Stop, so the film played on the phone by itself.
  it("ends no cast and says its Cast session lost, as that session ends with no Stop in Chrome's control: the device switched off, lost, or the phone's Wi-Fi gone (D553 §5)", async () => {
    const heard: Heard[] = [];
    const server = fakeTogetherServer();
    const services = underTheLoader(
      {
        "GET /me/devices": [200, { devices: [thisLaptop] }],
        "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }],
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
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    await act(async () => {
      device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
    expect(isCastSessionLost(9)).toBe(false);
    await act(async () => {
      device.vanish();
      await Promise.resolve();
    });
    await settleUntil(() => isCastSessionLost(9));
    // A hint for the remote, not an end: a Chromecast playing on is left playing, and the server's
    // silence limit ends a cast whose receiver is truly gone (D364 §6).
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/9/end")).toBe(false);
  });

  // Staging, 2026-12-09: a second person cast to the Chromecast this phone cast to; the phone's cast
  // ended as the receiver took theirs, and the phone's endSession(true) stopped the receiver
  // application under the second person's film.
  // Staging, 2026-12-11: a receiver refused for its version mid-cast went idle and the Pixel showed
  // no "Casting stopped". The page's own pieces, the link and the session ending after the message,
  // keep the words: what the device walk lost is outside them (VQ483).
  it("says casting stopped as its receiver, ready, says the core refused it for its version and its session then ends (D675 §9)", async () => {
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
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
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
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    await act(async () => {
      device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
    await act(async () => {
      device.say({ type: "failed", reason: "r", code: "versionMismatch" });
      device.vanish();
      await Promise.resolve();
    });
    await settleUntil(() => isCastSessionLost(9));
    expect(currentNotice()?.text).toBe("Casting stopped. Cast again.");
    expect(noted.mock.calls.map((call) => call.join(" "))).toContain(
      "Orpheum: the Cast receiver said the core refused it for its version: casting stopped",
    );
  });

  // The core's end of the cast says whether a person stopped it with its receiver still its own
  // (D686 §1): only then does the page stop the receiver application; any other end, a cast its
  // receiver took over for another's, or the word for another cast, it leaves (D661).
  it.each([
    { end: "a cast its receiver took over for another's", word: undefined, isStopped: false },
    { end: "another cast said stopped with its receiver", word: { castId: 8 }, isStopped: false },
    { end: "this cast said stopped with its receiver", word: { castId: 9 }, isStopped: true },
  ])(
    "at $end, stops its Cast session: $isStopped; leaves it otherwise, telling its receiver it is done (D661, D686 §2)",
    async ({ word, isStopped }) => {
      const server = fakeTogetherServer();
      const services = underTheLoader(
        {
          "GET /me/devices": [200, { devices: [thisLaptop] }],
          "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        },
        [],
        server,
      );
      givenHints(chromeHints);
      const device = givenCastSdk(vi.stubGlobal);
      mounted = await mount(
        withServices(
          <LiveProvider>
            <CastsKeptOnEveryPage />
            <CastTargets film={() => ({ fileId: 4, start: startAt(61_000) })} />
          </LiveProvider>,
          services,
        ),
      );
      await server.accept();
      await server.say({ type: "devices", deviceIds: [1] });
      await settleUntil(
        () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
      );
      await click(buttonWithText(mounted.container, chromecastSearch));
      await settleUntil(() => device.sent.length === 1);
      await act(async () => {
        device.say({ type: "ready", deviceId: 12 });
        await Promise.resolve();
      });
      await settleUntil(() => mounted?.container.textContent.includes("Asking") === true);
      const sending = {
        castId: 9,
        receiverDeviceId: 12,
        receiverName: "Living room TV",
        fileId: 4,
        itemName: "A film",
        durationMs: 0,
        isAccepted: true,
        isGuestReceiver: true,
      };
      await server.say({ type: "sending", sending });
      expect(device.endings()).toBe(0);
      await server.say(
        word === undefined
          ? { type: "sending" }
          : { type: "sending", stoppedWithItsReceiver: word },
      );
      await settleUntil(() => device.endings() === 1);
      expect(device.endedWith()).toEqual([isStopped]);
      // A stop is the receiver's end in itself; a leave tells the receiver first, which decides.
      expect(device.sent.slice(1)).toEqual(
        isStopped ? [] : [[guestCastNamespace, { type: "done", deviceId: 12 }]],
      );
    },
  );

  it("stops a receiver older than the page, left running on the device, and launches it again for the grant (the owner, 2026-11-12)", async () => {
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
    const device = givenCastSdk(vi.stubGlobal, true);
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
    await settleUntil(
      () => buttonWithText(mounted?.container ?? document.body, chromecastSearch) !== undefined,
    );
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    // The older page stopped, a second session launched it as it is now, which heard the grant.
    expect(device.endedWith()).toEqual([true]);
    expect(device.requests()).toBe(2);
    expect(device.sent[0]?.[0]).toBe(guestCastNamespace);
    await act(async () => {
      device.say({ type: "ready", deviceId: 12 });
      await Promise.resolve();
    });
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts"));
    const made = heard.find((each) => each.methodAndPath === "POST /me/casts");
    expect(made === undefined ? undefined : bodyField(made, "toDeviceId")).toBe(12);
    expect(mounted.container.textContent).not.toContain("could not take the cast");
  });

  it("finishes with the Cast session once its cast is over, the Cast menu closed (Stop casting on the remote), naming the device it cast to and stopping no receiver (D661)", async () => {
    const server = fakeTogetherServer();
    const services = underTheLoader({}, [], server);
    const finished: (number | undefined)[] = [];
    let stops = 0;
    const stop = (): void => {
      stops += 1;
    };
    const channel: CastChannel = {
      receiverName: "Living room TV",
      send: async () => {
        await Promise.resolve();
      },
      onMessage: () => undefined,
      onEnded: () => undefined,
      finish: (deviceId) => {
        finished.push(deviceId);
      },
      stopWithItsCast: stop,
      letGo: stop,
      stopOlderReceiver: stop,
      isOf: () => false,
    };
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastsKeptOnEveryPage />
        </LiveProvider>,
        services,
      ),
    );
    await server.accept();
    linkCastSession(services.api, { channel, deviceId: 12 }, 5);
    const casting = {
      castId: 5,
      receiverDeviceId: 12,
      receiverName: "Living room TV",
      fileId: 4,
      itemName: "A film",
      durationMs: 0,
      isAccepted: true,
    };
    await server.say({ type: "sending", sending: casting });
    expect(finished).toEqual([]);
    await server.say({ type: "sending" });
    await settleUntil(() => finished.length === 1);
    expect(finished).toEqual([12]);
    expect(stops).toBe(0);
  });
});

describe("the Debug drawer's Show cast log (the owner, 2026-11-12; R72)", () => {
  // Opens the Cast menu, debug tools shown or not, does what before says, and casts to the
  // Chromecast: what the device was handed, and the Debug drawer's box, if any, as it stood.
  async function castWithLogChoice(
    showsDebugTools: boolean,
    before: (box: HTMLInputElement | null) => Promise<void> = () => Promise.resolve(),
  ): Promise<{ readonly handed: unknown; readonly box: HTMLInputElement | null }> {
    const server = fakeTogetherServer();
    const services = underTheLoader(
      { "GET /me/devices": [200, { devices: [thisLaptop] }] },
      [],
      server,
    );
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    // The device's failure below, which ends the cast the test does not want, is said on the console.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mounted?.unmount();
    const panel = debugPanelIf(showsDebugTools);
    mounted = await mount(
      withServices(
        <DebugToolsContext value={panel}>
          {panel === undefined ? null : <DebugDrawer panel={panel} />}
          <LiveProvider>
            <CastTargets film={() => undefined} />
          </LiveProvider>
        </DebugToolsContext>,
        services,
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    await settleUntil(() => buttonWithText(document.body, chromecastSearch) !== undefined);
    const box = panel?.querySelector<HTMLInputElement>(".debug-drawer__cast-log input") ?? null;
    expect(mounted.container.querySelectorAll("input")).toHaveLength(box === null ? 0 : 1);
    await before(box);
    await click(buttonWithText(mounted.container, chromecastSearch));
    await settleUntil(() => device.sent.length === 1);
    await act(async () => {
      device.say({ type: "failed", reason: "not wanted by the test" });
      await Promise.resolve();
    });
    return { handed: device.sent[0]?.[1], box };
  }

  it("is in the drawer, never the Cast menu, only while the person shows debug tools, and without them has no effect, ticked or not", async () => {
    localStorage.setItem(isCastLogTickedKey, "1"); // ticked while debug tools were on
    const hidden = await castWithLogChoice(false);
    expect(hidden.box).toBeNull();
    expect(hidden.handed).toMatchObject({ type: "guest", grant });
    expect(hidden.handed).not.toHaveProperty("showsLog");
    const shown = await castWithLogChoice(true);
    expect(shown.box?.checked).toBe(true);
    expect(shown.box?.parentElement?.textContent).toContain("Show cast log");
    expect(shown.handed).toMatchObject({ type: "guest", grant, showsLog: true });
  });

  it("is off until ticked, kept in this browser once ticked, and only then hands the device the log", async () => {
    const unticked = await castWithLogChoice(true);
    expect(unticked.box?.checked).toBe(false);
    expect(unticked.handed).not.toHaveProperty("showsLog");
    const ticked = await castWithLogChoice(true, async (box) => {
      await click(box);
    });
    expect(ticked.handed).toMatchObject({ showsLog: true });
    expect(isCastLogTicked()).toBe(true);
    const untickedAgain = await castWithLogChoice(true, async (box) => {
      expect(box?.checked).toBe(true);
      await click(box);
    });
    expect(untickedAgain.handed).not.toHaveProperty("showsLog");
    expect(localStorage.getItem(isCastLogTickedKey)).toBeNull();
  });
});

describe("a Watch Together guest by link's Chromecast (D518)", () => {
  /** Each route a guest's membership may call (x-orpheum-capability member, none or media). */
  function membersRoutes(): readonly RegExp[] {
    const document: unknown = JSON.parse(
      readFileSync(path.join(import.meta.dirname, "../../../../api/openapi.json"), "utf8"),
    );
    const routes: RegExp[] = [];
    for (const [template, operations] of Object.entries(
      Reflect.get(document as object, "paths") as object,
    )) {
      for (const [method, operation] of Object.entries(operations as object)) {
        const capability: unknown = Reflect.get(operation as object, "x-orpheum-capability");
        if (capability === "member" || capability === "none" || capability === "media") {
          const pattern = `${method.toUpperCase()} ${template.replaceAll(/\{[^/}]+\}/gu, "[^/]+")}`;
          routes.push(new RegExp(`^${pattern}$`, "u"));
        }
      }
    }
    return routes;
  }

  it("asks its grant by the guest's membership, signed in as no one, hands it over with the membership's locator, and asks for no route a guest is refused", async () => {
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    const routes = membersRoutes();
    const asked: string[] = [];
    const refused: string[] = [];
    const api = createApi({
      getToken: () => undefined,
      fetch: (request: Request) => {
        const route = `${request.method} ${new URL(request.url).pathname.slice(apiPrefix.length)}`;
        asked.push(`${route} ${request.headers.get("Authorization") ?? "signed out"}`);
        if (!routes.some((each) => each.test(route))) {
          refused.push(route);
          return Promise.resolve(new Response("{}", { status: 403 }));
        }
        const answer = JSON.stringify({ grant });
        return Promise.resolve(
          new Response(answer, { status: 201, headers: { "Content-Type": "application/json" } }),
        );
      },
    });
    const ways = guestCastOf(
      {
        castReceiverAppId: "ABCD1234",
        askGuestCastGrant: askTogetherCastGrantOf(api, "the-guests-membership"),
        throughDiscovery: {
          clientApi: "https://discovery.example/api",
          coreId: "core-1",
          fingerprint: "fp-1",
        },
      },
      globalThis.location.origin,
    );
    expect(ways).toBeDefined();
    if (ways === undefined) {
      return;
    }
    const opening = openGuestReceiverBy(ways, {
      locator: "the-memberships-locator",
      showsLog: false,
    });
    await vi.waitFor(() => {
      expect(device.sent).toHaveLength(1);
    });
    device.say({ type: "ready", deviceId: 12 });
    const receiver = await opening;
    expect(receiver?.channel.receiverName).toBe("Living room TV");
    expect(receiver?.deviceId).toBe(12);
    expect(asked).toEqual(["POST /together/cast-grants Bearer the-guests-membership"]);
    const handed = JSON.stringify(device.sent[0]?.[1]);
    expect(handed).toContain(grant);
    expect(handed).toContain("the-memberships-locator");
    expect(refused).toEqual([]);
  });

  it("hands the Chromecast the range kept for a device of its name, and none where none is (D598 §3)", async () => {
    givenHints(chromeHints);
    const ways = guestCastOf(
      {
        castReceiverAppId: "ABCD1234",
        askGuestCastGrant: () => Promise.resolve(grant),
        throughDiscovery: {
          clientApi: "https://discovery.example/api",
          coreId: "core-1",
          fingerprint: "fp-1",
        },
      },
      globalThis.location.origin,
    );
    if (ways === undefined) {
      throw new Error("no way to cast to a Chromecast");
    }
    for (const kept of ["night", undefined] as const) {
      const device = givenCastSdk(vi.stubGlobal);
      const named: string[] = [];
      const opening = openGuestReceiverBy(ways, {
        locator: "the-memberships-locator",
        showsLog: false,
        soundRangeModeFor: (name) => {
          named.push(name);
          return kept;
        },
      });
      await vi.waitFor(() => {
        expect(device.sent).toHaveLength(1);
      });
      device.say({ type: "ready", deviceId: 12 });
      await opening;
      expect(named).toEqual(["Living room TV"]);
      const handed = device.sent[0]?.[1];
      if (kept === undefined) {
        expect(handed).not.toHaveProperty("soundRangeMode");
      } else {
        expect(handed).toMatchObject({ type: "guest", grant, soundRangeMode: kept });
      }
      vi.unstubAllGlobals();
    }
  });
});
