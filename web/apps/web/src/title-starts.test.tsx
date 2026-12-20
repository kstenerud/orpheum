// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { sending } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { TitleStarts } from "./title-starts.tsx";
import { feedSession } from "./session-store.ts";
import { keepMembership } from "./together-storage.ts";

describe("the starts on a title's page (D722 §7, D740 §1, D755 §3)", () => {
  let mounted: Mounted | undefined;
  let detach: (() => void) | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    detach?.();
    detach = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  /** A title's starts, film 4 as title 2, on a page whose live connection has opened. */
  async function starts(
    how: { readonly resumeMs?: number } = {},
  ): Promise<ReturnType<typeof fakeTogetherServer>> {
    const server = fakeTogetherServer();
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [] }],
        "GET /me/together": [200, { sessions: [] }],
      },
      [],
      "token",
    );
    mounted = await mount(
      withServices(
        <LiveProvider>
          <TitleStarts fileId={4} itemId={2} resumeMs={how.resumeMs ?? 0} />
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    await server.say({ type: "sending" });
    return server;
  }

  /** The row's starts in their order, each link by its words and where it goes. */
  const links = (): string[] =>
    [...(mounted?.container.querySelectorAll(":scope > a") ?? [])].map(
      (each) => `${each.textContent.trim()} ${each.getAttribute("href") ?? ""}`,
    );

  it("is Play alone, one link and no picker, while nothing is on and its person has not started it", async () => {
    await starts();
    expect(links()).toEqual(["Play /play/4?item=2"]);
    expect(mounted?.container.querySelector("button")).toBeNull();
  });

  it("says Resume at the point, with From the start beside it, where its person stopped partway", async () => {
    await starts({ resumeMs: 61_000 });
    expect(links()).toEqual([
      "Resume at 1:01 /play/4?item=2",
      "From the start /play/4?item=2&at=0",
    ]);
  });

  it("says Open remote, with From the start, while a receiver has taken a cast of it", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending });
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Open remote /play/4?item=2", "From the start /play/4?item=2&at=0"]);
  });

  it("plays its own film on the cast's device, not its remote, saying Play on it, while another film is cast (R31)", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending: { ...sending, fileId: 8 } });
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Play on Fire TV /play/4?item=2"]);
  });

  /** The store fed, for the hosted session's membership, a session playing the film fileId. */
  function sessionPlays(fileId: number): void {
    const snapshot = {
      status: "connected",
      memberId: 2,
      isHost: true,
      roster: [{ id: 2, name: "owner", joinOrder: 0, isHost: true, devices: [] }],
      group: { state: "playing", positionMs: 5000, rate: 1, fileId, itemId: 2 },
    } as unknown as TogetherSnapshot;
    act(() => {
      detach = feedSession("host-credential", {
        subscribe: () => () => undefined,
        snapshot: () => snapshot,
      });
    });
  }

  it("says Open player, with From the start, while the session this tab hosts plays it, and Play while it plays another", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts();
    sessionPlays(4);
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Open player /play/4?item=2", "From the start /play/4?item=2&at=0"]);
    detach?.();
    sessionPlays(8);
    await settleUntil(() => links()[0] === "Play /play/4?item=2");
    expect(links()).toEqual(["Play /play/4?item=2"]);
  });
});
