// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { soloStartWindow } from "@orpheum/sdk/start-window";
import { noRight, startingTuning } from "@orpheum/sdk/together";
import { beforeEach, describe, expect, it } from "vitest";

import { createNavigation } from "./navigation.ts";
import { buttonWithText, click, mount, servedBy, settleUntil, type Heard } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { neededMsKey, seekNeededMsKey } from "./start-needed.ts";
import { firstJoinLeadMs, startAheadOfPointMs } from "./together-start.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

/** A viewer back in its session whose group puts film 5 on in state at 600 s: its playback's ask. */
async function startsAsTheGroup(state: "playing" | "paused"): Promise<Record<string, unknown>> {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const services = {
    ...servedBy(
      {
        ...iceOfSessionOne,
        "POST /playback/t/report": [204, undefined],
        "POST /together/playback": [200, directDecision()],
      },
      heard,
    ),
    navigation: createNavigation(fakePlace("/together")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(welcome);
  const event = state === "playing" ? "played" : "paused";
  await server.say({
    type: "group",
    seq: 2,
    group: { state, positionMs: 600_000, rate: 1, fileId: 5, event, byMemberId: 1 },
  });
  const isAsked = (each: Heard): boolean => each.methodAndPath === "POST /together/playback";
  await settleUntil(() => heard.some(isAsked));
  mounted.unmount();
  const asked = heard.find(isAsked);
  return asked?.body as Record<string, unknown>;
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

// A Watch Together viewer's start asks a point and a window around it (D628 §4).
describe("a Watch Together viewer's start", () => {
  it("asks a point ahead of its playing group by the first join's lead, its window back to the group and 8 s ahead (D628 §4)", async () => {
    const body = await startsAsTheGroup("playing");
    const pointMs = body["startPointMs"] as number;
    // The group plays on from 600 s as the start is asked: a few ms on at most.
    expect(pointMs).toBeGreaterThanOrEqual(600_000 + firstJoinLeadMs);
    expect(pointMs).toBeLessThan(600_000 + firstJoinLeadMs + 1000);
    expect(body).toMatchObject({
      startBehindMs: firstJoinLeadMs,
      startAheadMs: startAheadOfPointMs,
    });
    expect(firstJoinLeadMs + startAheadOfPointMs).toBe(10_000);
  });

  it("asks ahead of its playing group by the larger of its device's last two starts and half a second (D631 §3)", async () => {
    window.localStorage.setItem(neededMsKey, "3000,1200");
    const body = await startsAsTheGroup("playing");
    const pointMs = body["startPointMs"] as number;
    expect(pointMs).toBeGreaterThanOrEqual(603_500);
    expect(pointMs).toBeLessThan(603_500 + 1000);
    expect(body).toMatchObject({ startBehindMs: 3500, startAheadMs: 6500 });
  });

  it("waits ahead no longer than its device's last seeks needed (D802)", async () => {
    window.localStorage.setItem(seekNeededMsKey, "120,300");
    const body = await startsAsTheGroup("playing");
    expect(body).toMatchObject({ startBehindMs: firstJoinLeadMs, startAheadMs: 300 });
  });

  it("asks 2 s ahead where what its device kept is no start's (D631 §2)", async () => {
    window.localStorage.setItem(neededMsKey, "fast,1200");
    const body = await startsAsTheGroup("playing");
    expect(body).toMatchObject({ startBehindMs: firstJoinLeadMs });
  });

  it("asks where its paused group is, in a person's own window (D628 §4)", async () => {
    const body = await startsAsTheGroup("paused");
    expect(body).toMatchObject({ startPointMs: 600_000, ...soloStartWindow });
  });
});
