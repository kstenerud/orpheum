// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { startChromecastConnecting } from "./google-cast-connecting.ts";
import { LiveProvider } from "./live.tsx";
import { sending } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { TitleProgress, TitleStarts } from "./title-starts.tsx";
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

  /** The starts in their order, each link by its name and where it goes. */
  const links = (): string[] =>
    [...(mounted?.container.querySelectorAll(":scope > a") ?? [])].map(
      (each) =>
        `${each.getAttribute("aria-label") ?? each.textContent.trim()} ${each.getAttribute("href") ?? ""}`,
    );

  it("is Play alone, one link and no picker, while nothing is on and its person has not started it", async () => {
    await starts();
    expect(links()).toEqual(["Play /play/4?item=2"]);
    expect(mounted?.container.querySelector("button")).toBeNull();
  });

  it("is Play's triangle alone, named Play, where its person has not started it", async () => {
    await starts();
    const play = mounted?.container.querySelector("a");
    expect(play?.className).toBe("icon-button title__play-link");
    expect(play?.textContent).toBe("");
  });

  // No From the start beside it (the owner, 2026-12-20: "get rid of "from start" entirely").
  it("says Resume from the point, alone, where its person stopped partway", async () => {
    await starts({ resumeMs: 61_000 });
    expect(links()).toEqual(["Resume from 1:01 /play/4?item=2"]);
  });

  // The owner, 2026-12-22: "The resume button takes up too much space" (D790): its triangle alone,
  // as where nothing was watched, its words its name.
  it("draws Resume as Play's triangle alone where its person stopped partway, named Resume from the point", async () => {
    await starts({ resumeMs: 61_000 });
    const play = mounted?.container.querySelector("a");
    expect(play?.className).toBe("icon-button title__play-link");
    expect(play?.querySelector("svg")).not.toBeNull();
    expect(play?.textContent).toBe("");
    expect(play?.getAttribute("aria-label")).toBe("Resume from 1:01");
  });

  it("says Open remote in its words where its person stopped partway and a receiver has taken a cast of it", async () => {
    const server = await starts({ resumeMs: 61_000 });
    await server.say({ type: "sending", sending });
    await settleUntil(() => links()[0] !== "Resume from 1:01 /play/4?item=2");
    expect(links()).toEqual(["Open remote /play/4?item=2"]);
  });

  it("says Open remote while a receiver has taken a cast of it", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending });
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Open remote /play/4?item=2"]);
  });

  it("plays its own film on the cast's device, not its remote, saying Play on it, while another film is cast (R31)", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending: { ...sending, fileId: 8 } });
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Play on Fire TV /play/4?item=2"]);
  });

  // A beta tester, 2026-12-25: Play pressed while a picked Chromecast connected played in the browser
  // (D854 §1); its Play page now waits for the cast and sends the film there.
  it("says Play on the Chromecast being connected, before its cast is made", async () => {
    await starts();
    const connect = startChromecastConnecting("Attic TV", () => undefined);
    try {
      await settleUntil(() => links()[0] !== "Play /play/4?item=2");
      expect(links()).toEqual(["Play on Attic TV /play/4?item=2"]);
    } finally {
      act(() => {
        connect.end();
      });
    }
    await settleUntil(() => links()[0] === "Play /play/4?item=2");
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

  it("says Open player while the session this tab hosts plays it, and Play while it plays another", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts();
    sessionPlays(4);
    await settleUntil(() => links()[0] !== "Play /play/4?item=2");
    expect(links()).toEqual(["Open player /play/4?item=2"]);
    detach?.();
    sessionPlays(8);
    await settleUntil(() => links()[0] === "Play /play/4?item=2");
    expect(links()).toEqual(["Play /play/4?item=2"]);
  });
});

describe("the timing line above a title's actions row (D790, D795)", () => {
  /** What the line says for a point and a length; null where none is drawn. */
  async function lineFor(resumeMs: number, durationMs: number): Promise<string | null> {
    const shown = await mount(<TitleProgress resumeMs={resumeMs} durationMs={durationMs} />);
    const text = shown.container.querySelector(".title-head__progress")?.textContent ?? null;
    shown.unmount();
    return text;
  }

  it("says the point out of the length, as the bar does", async () => {
    expect(await lineFor(2_094_000, 123 * 60_000)).toBe("34:54 / 2:03:00");
  });

  it("says the point alone where the length is unknown, the length alone where it was not started, and nothing where neither is known", async () => {
    expect(await lineFor(61_000, 0)).toBe("1:01");
    expect(await lineFor(0, 123 * 60_000)).toBe("2:03:00");
    expect(await lineFor(0, 0)).toBeNull();
  });
});
