// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act } from "react";
import { describe, expect, it } from "vitest";

import { offerAirPlayHere } from "./airplay-here.ts";
import { sessionAirPlayGrants } from "./airplay.ts";
import { connectionOf, holdConnection, type ConnectionOf } from "./session-connection.ts";
import { welcome } from "./test-castee.tsx";
import { fakeTogetherServer } from "./test-together.ts";

/** The membership's connection through a fake server of its own. */
function aMembership(): {
  readonly of: ConnectionOf;
  readonly server: ReturnType<typeof fakeTogetherServer>;
} {
  const server = fakeTogetherServer();
  return {
    of: {
      credential: "viewer-credential",
      sessionToken: undefined,
      openSocket: server.openSocket,
      pathBack: undefined,
    },
    server,
  };
}

/** The role messages the page's device sent, and the role its hello said, in order. */
function rolesSaid(server: ReturnType<typeof fakeTogetherServer>): unknown[] {
  return server.heard
    .filter((message) => message["type"] === "hello" || message["type"] === "role")
    .map((message) => message["role"]);
}

const player = { isPlayer: true, isVoice: false };
const panel = { isPlayer: false, isVoice: false };
const voice = { isPlayer: false, isVoice: true };

describe("the page's one Watch Together connection of a membership", () => {
  it("is one socket, one device, for every part of the page that holds it: the bar, what plays and the dialog", async () => {
    const { of, server } = aMembership();
    const holds = [
      holdConnection(of, panel),
      holdConnection(of, player),
      holdConnection(of, panel),
    ];
    await server.accept();
    expect(server.openedCount()).toBe(1);
    expect(holds.every((hold) => hold.connection === connectionOf(of))).toBe(true);
    expect(rolesSaid(server)).toEqual(["video"]);
    act(() => {
      for (const hold of holds) {
        hold.release();
      }
    });
  });

  it("closes as the last part lets it go, and not before", async () => {
    const { of, server } = aMembership();
    const bar = holdConnection(of, panel);
    const dialog = holdConnection(of, panel);
    await server.accept();
    await server.say(welcome);
    act(() => {
      bar.release();
    });
    expect(connectionOf(of).snapshot().status).toBe("connected");
    act(() => {
      dialog.release();
    });
    expect(connectionOf(of).snapshot().status).not.toBe("connected");
    expect(server.openedCount()).toBe(1);
  });

  it("says its role anew as a player comes and goes, and both while its voice talks too", async () => {
    const { of, server } = aMembership();
    const bar = holdConnection(of, panel);
    await server.accept();
    await server.say(welcome);
    const playing = holdConnection(of, player);
    const talking = holdConnection(of, voice);
    act(() => {
      talking.release();
    });
    act(() => {
      playing.release();
    });
    expect(rolesSaid(server)).toEqual(["panel", "video", "both", "video", "panel"]);
    expect(server.heard.filter((message) => message["type"] === "role")).toEqual([
      { type: "role", role: "video", canSetRate: true },
      { type: "role", role: "both", canSetRate: true },
      { type: "role", role: "video", canSetRate: true },
      { type: "role", role: "panel" },
    ]);
    expect(server.openedCount()).toBe(1);
    act(() => {
      bar.release();
    });
  });

  it("is made anew for a part shown after it ended and was let go, so it reads no end it had", async () => {
    const { of, server } = aMembership();
    const page = holdConnection(of, player);
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "uploadFull" });
    const ended = connectionOf(of);
    expect(ended.snapshot().status).toBe("ended");
    act(() => {
      page.release();
    });
    const again = connectionOf(of);
    expect(again).not.toBe(ended);
    expect(again.snapshot().status).not.toBe("ended");
    const back = holdConnection(of, player);
    expect(back.connection).toBe(again);
    act(() => {
      back.release();
    });
  });

  it("is the one a part read as it was drawn when the part before it is let go first: a cast's press, then its ready page", async () => {
    const { of, server } = aMembership();
    const press = holdConnection(of, player);
    await server.accept();
    const read = connectionOf(of); // the ready page drawn, the press still held
    act(() => {
      press.release();
    });
    const ready = holdConnection(of, player); // as it plays what is cast
    expect(ready.connection).toBe(read);
    await server.accept();
    await server.say(welcome);
    expect(read.snapshot().status).toBe("connected");
    act(() => {
      ready.release();
    });
  });

  it("says the cast this tab's browser makes as it changes, and no longer once let go (D871 §8)", async () => {
    const { of, server } = aMembership();
    let isPlaying = false;
    const unoffer = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => isPlaying,
      start: () => undefined,
      showControls: () => undefined,
    });
    const said = (): unknown[] =>
      server.heard
        .filter((message) => message["type"] === "casting")
        .map((message) => message["casting"] ?? "none");
    const hold = holdConnection(of, player);
    await server.accept();
    await server.say(welcome);
    expect(said()).toEqual([]);
    isPlaying = true;
    act(unoffer);
    const unofferPlaying = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => isPlaying,
      start: () => undefined,
      showControls: () => undefined,
    });
    expect(said()).toEqual([{ kind: "airPlay" }]);
    isPlaying = false;
    act(unofferPlaying);
    expect(said()).toEqual([{ kind: "airPlay" }, "none"]);
    act(() => {
      hold.release();
    });
    const after = offerAirPlayHere({
      mediaToken: "media",
      grants: sessionAirPlayGrants,
      isPlaying: () => true,
      start: () => undefined,
      showControls: () => undefined,
    });
    expect(said()).toEqual([{ kind: "airPlay" }, "none"]);
    after();
  });
});
