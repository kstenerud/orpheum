// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { filmReads, welcome } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { keptSockets } from "./test-group-guest.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { keepMembership } from "./together-storage.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

async function heldAcrossNoBar(keep: () => void, sessionId: number): Promise<boolean[][]> {
  keep();
  const sockets = liveAndSession();
  const kept = keptSockets(sockets.openSocket);
  const services = servedBy(
    {
      "GET /me/casts": [200, { casts: [] }],
      "GET /me/devices": [200, { devices: [] }],
      [`GET /together/${String(sessionId)}`]: [
        200,
        { sessionId, links: [], members: [], fileId: 0 },
      ],
      "GET /files/4/up-next": [200, {}],
      ...filmReads,
    },
    [],
    "token",
  );
  let drawNone = (): void => undefined;
  function Frame(): JSX.Element {
    const [isBarDrawn, setIsBarDrawn] = useState(true);
    drawNone = () => {
      setIsBarDrawn(false);
    };
    return <NowPlayingPlace form="rail" isBarDrawn={isBarDrawn} />;
  }
  mounted = await mount(
    withServices(
      <LiveProvider>
        <Frame />
      </LiveProvider>,
      { ...services, openTogetherSocket: kept.openSocket },
    ),
  );
  await sockets.live.accept();
  await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
  await settleUntil(() => sockets.session.openedCount() > 0);
  await sockets.session.accept();
  await sockets.session.say({ ...welcome, sessionId });
  const closedNow = (): boolean[] => kept.opened.slice(1).map((socket) => socket.isClosed);
  const before = closedNow();
  await act(async () => {
    drawNone();
    await Promise.resolve();
  });
  await settleUntil(() => mounted?.container.querySelector(".now-playing") === null);
  return [before, closedNow()];
}

describe("the bar's place where no bar is drawn (D913 §2)", () => {
  // The bar held the page's one connection to the session (D759): with no bar drawn on a Play page,
  // its holder changed as the page came, the host's closing as they pressed Play, the player opening
  // another, and the group never heard the film put on (2027-01-01, nine end-to-end specs).
  it("keeps the session this tab hosts connected as a Play page draws no bar, no second connection opened", async () => {
    const held = await heldAcrossNoBar(() => {
      keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    }, 7);
    expect(held).toEqual([[false], [false]]);
  });

  it("keeps the session its person joined as a guest connected as a Play page draws no bar, no second connection opened", async () => {
    const held = await heldAcrossNoBar(() => {
      keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    }, 8);
    expect(held).toEqual([[false], [false]]);
  });
});
