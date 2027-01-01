// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { reconnectingSaidForMs } from "./local-devices-sheet.ts";
import type { LocalDevice } from "./my-playing.ts";
import {
  deviceRow,
  idleDevice,
  LocalDevicesShown,
  localDevicesAnswer,
} from "./test-local-devices.tsx";
import { LiveProvider } from "./live.tsx";
import {
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  unreachable,
  type Mounted,
} from "./test-dom.tsx";
import { cast, sending, welcome } from "./test-castee.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer, liveAndSession } from "./test-together.ts";

/** This device, named name, as GET /me/local-devices lists it. */
function thisDevice(name: string): LocalDevice {
  return { ...idleDevice(1, name), isThisDevice: true };
}

/** Whether the row of the device named name can be pressed; undefined with no such row. */
function isPressable(name: string): boolean | undefined {
  const row = deviceRow(name);
  return row === undefined ? undefined : !row.matches(":disabled");
}

type Routes = Record<string, Parameters<typeof servedBy>[0][string]>;

describe("Local devices as the live connection says what is open", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
  });

  async function shownWith(routes: Routes): Promise<ReturnType<typeof fakeTogetherServer>> {
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <LocalDevicesShown film={() => undefined} />
        </LiveProvider>,
        { ...servedBy(routes, [], "token"), openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "welcome" });
    return server;
  }

  it("keeps its rows but lets none be pressed, saying it reconnects, while the live connection is down (plans/local-devices.md §1.5)", async () => {
    const server = await shownWith(
      localDevicesAnswer([thisDevice("Phone"), idleDevice(3, "Fire TV")]),
    );
    await settleUntil(() => deviceRow("Fire TV") !== undefined);
    expect(isPressable("Fire TV")).toBe(true);
    expect(mounted?.container.textContent).not.toContain("Reconnecting to the server…");
    await server.drop();
    expect(isPressable("Fire TV")).toBe(false);
    expect(mounted?.container.textContent).toContain("Reconnecting to the server…");
  });

  it("says the server could not be reached once down thirty seconds, no read having failed (D564 §4, the clock alone)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    const server = await shownWith(
      localDevicesAnswer([thisDevice("Phone"), idleDevice(3, "Fire TV")]),
    );
    await settleUntil(() => deviceRow("Fire TV") !== undefined);
    await server.drop();
    const text = (): string => mounted?.container.textContent ?? "";
    await act(async () => {
      vi.advanceTimersByTime(reconnectingSaidForMs - 1_000);
      await Promise.resolve();
    });
    expect(text()).not.toContain("The server could not be reached");
    expect(isPressable("Fire TV")).toBe(false);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
      await Promise.resolve();
    });
    expect(text()).toContain("The server could not be reached");
    expect(isPressable("Fire TV")).toBe(false);
  });

  it("lists a device signed in while the sheet is open, as it connects (the owner, staging, 2026-11-07; D875 §7 item 1)", async () => {
    const routes: Routes = { ...localDevicesAnswer([thisDevice("Mac")]) };
    const server = await shownWith(routes);
    await server.say({ type: "devices", deviceIds: [1], inFrontDeviceIds: [1] });
    await settleAnswers();
    expect(mounted?.container.textContent).toContain(
      "Any device on this network that has Orpheum open",
    );
    Object.assign(routes, localDevicesAnswer([thisDevice("Mac"), idleDevice(2, "Phone")]));
    await server.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [2] });
    await settleUntil(() => deviceRow("Phone") !== undefined);
    expect(isPressable("Phone")).toBe(true);
  });
});

describe("Local devices while the receiver of the cast this device sends waits for OK", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** This device's State line, its row's. */
  const ownState = (): string | null | undefined =>
    document.body.querySelector(".local-devices > li:first-child .local-devices__state")
      ?.textContent;

  it("says This device's cast waits for OK on its receiver, never pressed since it loaded, not that it connects (D468 §2; the torture walk on staging, 2026-12-28)", async () => {
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <LocalDevicesShown film={() => undefined} />
        </LiveProvider>,
        {
          ...servedBy(
            {
              ...localDevicesAnswer([thisDevice("Pixel"), idleDevice(2, "Fire TV")]),
              "GET /me/casts": [200, { casts: [{ ...cast, isAccepted: false }] }],
            },
            [],
            "token",
          ),
          openTogetherSocket: sockets.openSocket,
        },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    await settleUntil(() => ownState() === "Connecting to Fire TV…");
    await sockets.session.accept();
    await sockets.session.say(welcome);
    const receiver = {
      id: 6,
      role: "video",
      status: "loading",
      isCastee: true,
      castState: "waitingForOK",
    };
    await sockets.session.say({
      type: "roster",
      roster: [
        { id: 2, name: "owner", isHost: true, devices: [{ id: 5, role: "panel" }, receiver] },
      ],
    });
    await settleUntil(() => ownState() === "Waiting for OK on Fire TV");
    expect(ownState()).toBe("Waiting for OK on Fire TV");
  });

  // The torture walk, 2026-12-28: a receiver loaded again mid-cast waited for its press, and its
  // sender's row said the film was paused on it (the owner: "yes go ahead").
  it("says This device's cast waits for OK on its receiver loaded again since it took the cast, not that the film is paused there", async () => {
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <LocalDevicesShown film={() => undefined} />
        </LiveProvider>,
        {
          ...servedBy(
            {
              ...localDevicesAnswer([thisDevice("Pixel"), idleDevice(2, "Fire TV")]),
              "GET /me/casts": [200, { casts: [cast] }],
            },
            [],
            "token",
          ),
          openTogetherSocket: sockets.openSocket,
        },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "sending", sending });
    await sockets.session.accept();
    await sockets.session.say(welcome);
    const receiver = {
      id: 6,
      role: "video",
      status: "loading",
      isCastee: true,
      castState: "waitingForOK",
    };
    await sockets.session.say({
      type: "roster",
      roster: [
        { id: 2, name: "owner", isHost: true, devices: [{ id: 5, role: "panel" }, receiver] },
      ],
    });
    await settleUntil(() => ownState() === "Waiting for OK on Fire TV");
    expect(ownState()).toBe("Waiting for OK on Fire TV");
  });
});

describe("Local devices while the page makes new connections (D564 §4)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
  });

  let showSheet: (isShown: boolean) => void = () => undefined;
  /** Local devices, closed and opened again within the one live connection, as a person does. */
  function Reopened(): JSX.Element | null {
    const [isShown, setIsShown] = useState(true);
    showSheet = setIsShown;
    return isShown ? <LocalDevicesShown film={() => undefined} /> : null;
  }

  async function shown(isShown: boolean): Promise<void> {
    await act(async () => {
      showSheet(isShown);
      await settleAnswers();
    });
  }

  /**
   * The sheet, its list read and the TV offered, then the live connection lost and the sheet opened
   * again, its read of the devices failing.
   */
  async function reopenedWhileReconnecting(): Promise<{
    readonly routes: Routes;
    readonly server: ReturnType<typeof fakeTogetherServer>;
    readonly pathBack: () => Promise<void>;
  }> {
    const routes: Routes = {
      ...localDevicesAnswer([thisDevice("Phone"), idleDevice(3, "Fire TV")]),
    };
    const server = fakeTogetherServer();
    const listeners: (() => void)[] = [];
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Reopened />
        </LiveProvider>,
        {
          ...servedBy(routes, [], "token"),
          openTogetherSocket: server.openSocket,
          onPathBack: (listener) => {
            listeners.push(listener);
            return () => undefined;
          },
        },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 3], inFrontDeviceIds: [1, 3] });
    await settleUntil(() => isPressable("Fire TV") === true);
    await shown(false);
    await server.drop();
    routes["GET /me/local-devices"] = unreachable;
    await shown(true);
    const pathBack = async (): Promise<void> => {
      await act(async () => {
        for (const listener of listeners) {
          listener();
        }
        await settleAnswers();
      });
    };
    return { routes, server, pathBack };
  }

  it("says it reconnects, keeping the devices it listed, offered once it has connected again", async () => {
    const { routes, server, pathBack } = await reopenedWhileReconnecting();
    const text = (): string => mounted?.container.textContent ?? "";
    expect(text()).toContain("Reconnecting to the server…");
    expect(text()).not.toContain("The server could not be reached");
    expect(isPressable("Fire TV")).toBe(false);
    Object.assign(
      routes,
      localDevicesAnswer([thisDevice("Phone"), idleDevice(3, "Fire TV"), idleDevice(5, "Laptop")]),
    );
    await pathBack();
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1, 3, 5], inFrontDeviceIds: [1, 3, 5] });
    await settleUntil(() => deviceRow("Laptop") !== undefined);
    expect(text()).not.toContain("Reconnecting to the server…");
    expect(isPressable("Laptop")).toBe(true);
  });

  it("says the server could not be reached once it has not connected for thirty seconds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    await reopenedWhileReconnecting();
    const text = (): string => mounted?.container.textContent ?? "";
    await act(async () => {
      vi.advanceTimersByTime(reconnectingSaidForMs - 1_000);
      await Promise.resolve();
    });
    expect(text()).not.toContain("The server could not be reached");
    await act(async () => {
      vi.advanceTimersByTime(1_000);
      await Promise.resolve();
    });
    expect(text()).toContain("The server could not be reached");
    expect(isPressable("Fire TV")).toBe(false);
  });
});
