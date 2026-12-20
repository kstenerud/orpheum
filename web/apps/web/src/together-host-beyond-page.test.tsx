// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fire, mount, servedBy } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { HostPlaysTogether } from "./together-host.tsx";

beforeEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
});

/** The session of a host whose playing video, shown as fields say, was paused by no command of its page. */
async function pausedUnmarked(fields: object): Promise<ReturnType<typeof fakeTogetherServer>> {
  const video = document.createElement("video");
  let isPaused = false;
  Object.defineProperty(video, "paused", { get: () => isPaused, configurable: true });
  Object.defineProperty(video, "error", { value: null, configurable: true });
  Object.defineProperty(video, "readyState", { value: 4, configurable: true });
  Object.defineProperty(video, "duration", { value: 1200, configurable: true });
  Object.defineProperties(video, Object.getOwnPropertyDescriptors(fields));
  const server = fakeTogetherServer();
  const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
  await mount(
    withServices(
      <HostPlaysTogether fileId={5} video={video} startPositionMs={0} cannotKeepUp={undefined} />,
      services,
    ),
  );
  await server.accept();
  await server.say({
    type: "welcome",
    deviceId: 999,
    rights: noRight,
    tuning: startingTuning,
    seq: 1,
    memberId: 1,
    isHost: true,
    group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    roster: [
      { id: 1, name: "Karl", isHost: true, devices: [{ id: 9, role: "video", isLeader: true }] },
    ],
  });
  isPaused = true;
  await fire(video, new Event("pause"));
  return server;
}

/** The names of the commands the host's page sent its session. */
function commandsOf(server: ReturnType<typeof fakeTogetherServer>): unknown[] {
  return server.heard
    .filter((message) => message["type"] === "command")
    .map((message) => message["command"]);
}

/** Whether the host's page told its session of a pause or play of its device's it undid. */
function hasNotedADevicesMove(server: ReturnType<typeof fakeTogetherServer>): boolean {
  return server.heard.some((message) => JSON.stringify(message).includes('"kind":"devicesMove"'));
}

describe("a pause no command of the host's page made (D630 §1)", () => {
  it("is the host's own in an iPhone's full-screen player, whose controls the page cannot mark", async () => {
    const server = await pausedUnmarked({ webkitDisplayingFullscreen: true });
    await vi.waitFor(() => {
      expect(commandsOf(server)).toContain("pause");
    });
    expect(hasNotedADevicesMove(server)).toBe(false);
  });

  it("is its device's on the page itself: noted, and no pause sent", async () => {
    const server = await pausedUnmarked({});
    await vi.waitFor(() => {
      expect(hasNotedADevicesMove(server)).toBe(true);
    });
    expect(commandsOf(server)).not.toContain("pause");
  });
});
