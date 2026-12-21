// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { stallAfterMs } from "@orpheum/player";
import { noRight, startingTuning } from "@orpheum/sdk/together";
import { playedMutedEvent } from "@orpheum/sdk/together-sound";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resumes } from "./router.ts";
import { OpenedAsContext } from "./around-file.ts";
import { Screen } from "./app.tsx";
import { commandEventName } from "./input-commands.ts";
import { Play } from "./play.tsx";
import { buttonWithText, click, mount, servedBy, settleUntil, type Heard } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { currentNotice, dismissNotice } from "./notice.ts";
import { fakeTogetherServer } from "./test-together.ts";
import { HostPlaysTogether } from "./together-host.tsx";
import { TogetherButton } from "./together-over-the-film.tsx";
import { useSequenceCommands } from "./up-next.tsx";

const karl = { id: 1, name: "Karl", isHost: true };

beforeEach(() => {
  window.sessionStorage.clear();
});

/** This tab hosting session 3. */
function hostSession(): void {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
}

describe("the host's player in a session (D246 §5)", () => {
  it("puts the film on for everyone from where it starts, and leaves it playing on leaving (D364 §15)", async () => {
    hostSession();
    const server = fakeTogetherServer();
    const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
    const mounted = await mount(
      withServices(
        <HostPlaysTogether
          fileId={5}
          video={null}
          startPositionMs={61_000}
          cannotKeepUp={undefined}
        />,
        services,
      ),
    );
    await server.accept();
    expect(server.heard[0]).toMatchObject({
      type: "hello",
      credential: "host-credential",
      sessionToken: "token",
    });
    await server.say({
      type: "welcome",
      deviceId: 999,
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 1,
      isHost: true,
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    expect(server.heard).toContainEqual({
      type: "command",
      command: "changeItem",
      fileId: 5,
      positionMs: 61_000,
      basedOnSeq: 1,
    });
    expect(mounted.container.textContent).toContain("Watch Together is on");
    // Drawn as the session's panel, which the sign over the film moves over it (D423).
    expect(mounted.container.querySelector(".together-panel")?.textContent).toContain(
      "Watch Together is on",
    );
    // The Voices ↔ Film slider is the player's 🔈's over the film, never under the stage (the owner,
    // 2026-11-26: "merged into the volume button in the bottom bar"; D768 §5).
    expect(mounted.container.querySelector(".voices-balance")).toBeNull();
    mounted.unmount();
    // Leaving the player stops nothing for the group: Stop, or another film, does (D246 §5 withdrawn).
    expect(server.heard.filter((message) => message["command"] === "stop")).toEqual([]);
  });

  // One file's bytes filed as a film and as an episode play as the title they were opened from
  // (B0 question 20): the group is told the title, so it plays on as the episode, not the film.
  it("puts the film on for everyone as the title it was opened from", async () => {
    hostSession();
    const server = fakeTogetherServer();
    const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
    const mounted = await mount(
      withServices(
        <OpenedAsContext value={50}>
          <HostPlaysTogether
            fileId={5}
            video={null}
            startPositionMs={61_000}
            cannotKeepUp={undefined}
          />
        </OpenedAsContext>,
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
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    expect(server.heard).toContainEqual(
      expect.objectContaining({ command: "changeItem", fileId: 5, itemId: 50 }),
    );
    mounted.unmount();
  });

  it("leaves the film's volume out of the panel in Watch Together's dialog over the film, the slider row carrying it (D440 §8)", async () => {
    hostSession();
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        { "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }] },
        [],
        "token",
      ),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(
      withServices(
        <>
          <TogetherButton isOverVideo onOpenChange={() => undefined} />
          <HostPlaysTogether fileId={5} video={null} startPositionMs={0} cannotKeepUp={undefined} />
        </>,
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
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    // Nor on its page under the stage: 🔈 carries it there too (the owner, 2026-11-26).
    expect(mounted.container.querySelector(".together-panel .voices-balance")).toBeNull();
    const hostLine = "this plays for everyone in your session";
    expect(mounted.container.querySelector(".together-panel")?.textContent).toContain(hostLine);
    await click(
      mounted.container.querySelector(
        ':is(button, [role=button])[aria-label="Watch Together is on: its controls"]',
      ),
    );
    await settleUntil(
      () =>
        document.querySelector("dialog[open]")?.textContent.includes("End session for everyone") ===
        true,
    );
    expect(document.querySelector("dialog[open] .voices-balance")).toBeNull();
    // Nor the host's line that the session is on, which the controls above say: it read as a
    // second dialog under the first (the owner, staging, 2026-11-07).
    expect(document.querySelector("dialog[open]")?.textContent).not.toContain(hostLine);
    mounted.unmount();
  });

  it("goes home, told, as the session ends while its film plays here, the film played on alone no more (D389 §1)", async () => {
    hostSession();
    const server = fakeTogetherServer();
    const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
    services.navigation.go({ screen: "play", fileId: 5, start: resumes });
    const mounted = await mount(
      withServices(
        <HostPlaysTogether fileId={5} video={null} startPositionMs={0} cannotKeepUp={undefined} />,
        services,
      ),
    );
    await server.accept();
    await server.say({ type: "ended", reason: "hostEnded" });
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    const notice = currentNotice();
    expect(notice?.text).toBe("The Watch Together session was ended on another of your devices.");
    if (notice !== undefined) {
      dismissNotice(notice);
    }
    mounted.unmount();
  });

  it("offers the host a tap for sound when the browser plays the film muted, as after a reload", async () => {
    hostSession();
    const server = fakeTogetherServer();
    const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
    const video = document.createElement("video");
    const mounted = await mount(
      withServices(
        <HostPlaysTogether
          fileId={5}
          video={video}
          startPositionMs={61_000}
          cannotKeepUp={undefined}
        />,
        services,
      ),
    );
    await server.accept();
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    video.muted = true;
    await act(async () => {
      video.dispatchEvent(new Event(playedMutedEvent));
      await Promise.resolve();
    });
    await click(buttonWithText(mounted.container, "Click to turn the sound on"));
    expect(video.muted).toBe(false);
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    mounted.unmount();
  });

  it("follows the player's new video when it moves to a lower quality, stopping nothing", async () => {
    hostSession();
    // The film plays, as the host's does when it puts its film on: an element not yet played stands paused.
    const playingVideo = (): HTMLVideoElement => {
      const video = document.createElement("video");
      Object.defineProperty(video, "paused", { value: false, configurable: true });
      return video;
    };
    const server = fakeTogetherServer();
    const services = { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket };
    let showVideo: (video: HTMLVideoElement) => void = () => undefined;
    function Moving(): JSX.Element {
      const [video, setVideo] = useState(playingVideo);
      showVideo = setVideo;
      return (
        <HostPlaysTogether
          fileId={5}
          video={video}
          startPositionMs={61_000}
          cannotKeepUp={undefined}
        />
      );
    }
    const mounted = await mount(withServices(<Moving />, services));
    await server.accept();
    await server.say({
      type: "welcome",
      deviceId: 999,
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 1,
      isHost: true,
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    await act(async () => {
      showVideo(playingVideo());
      await Promise.resolve();
    });
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "playing", positionMs: 61_000, rate: 1, fileId: 5 },
    });
    const commands = server.heard.filter((message) => message["type"] === "command");
    expect(commands.map((command) => command["command"])).toEqual(["changeItem"]);
    expect(server.openedCount()).toBe(1);
    mounted.unmount();
  });

  it("keeps the session through the play page's move to a lower quality, stopping nothing", async () => {
    window.localStorage.setItem("orpheum.audioOutput", "speakers");
    hostSession();
    const server = fakeTogetherServer();
    const offer = {
      url: "/api/v1/bytes/media/chunks/t/master.m3u8",
      startAtBps: 1_242_000,
      qualityKbps: 700,
      height: 432,
      isBelowTheLowest: false,
      soundCarriedGainDb: 0,
      isReady: true,
      filmPictureKbps: 2_400,
    };
    const services = {
      ...servedBy(
        {
          "POST /playback": [200, directDecision()],
          "POST /playback/t/report": [200, { lowerQuality: offer }],
          "GET /files/5/waits": [200, {}],
          "GET /files/5/up-next": [200, {}],
          "GET /files/5/trickplay": [404, {}],
          "GET /files/5/availability": [200, {}],
          "PUT /playback/t/wants": [204, null],
          "DELETE /playback/t": [204, null],
        },
        [],
        "token",
      ),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<Play fileId={5} start={resumes} />, services));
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
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    // Playing, it runs out of data, and the report's answer moves it to the lower quality.
    Object.defineProperty(video, "paused", { value: false });
    await act(async () => {
      // The stall's wait on fake time, not the real clock's (rule 16; the test audit, 2026-10-08).
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        video.dispatchEvent(new Event("playing"));
        video.dispatchEvent(new Event("waiting"));
        await vi.advanceTimersByTimeAsync(stallAfterMs + 50);
      } finally {
        vi.useRealTimers();
      }
    });
    expect(mounted.container.textContent).toContain("moves to a lower quality");
    expect(server.heard.filter((message) => message["type"] === "command")).toEqual([]);
    expect(server.openedCount()).toBe(1);
    mounted.unmount();
  });

  it("is what the play page does while this tab hosts a session, and nothing without one", async () => {
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          "POST /playback": [200, directDecision()],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        },
        [],
        "token",
      ),
      openTogetherSocket: server.openSocket,
    };
    const view = <Play fileId={2} start={resumes} />;
    const alone = await mount(withServices(view, services));
    expect(server.openedCount()).toBe(0);
    alone.unmount();
    hostSession();
    const hosting = await mount(withServices(view, services));
    await act(async () => {
      await Promise.resolve();
    });
    expect(server.openedCount()).toBe(1);
    hosting.unmount();
  });
});

// The owner, walking Watch Together on staging (2026-12-04), the offer run out on an episode and the
// next one opened in its middle: "It should have started at the beginning."
describe("the next episode a host moves on to", () => {
  it("is put on for everyone at 0:00, though the host had left it in its middle", async () => {
    const heard: Heard[] = [];
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          "POST /playback": [200, directDecision({ resumePositionMs: 1_150_000 })],
          "PUT /files/4/preferences": [204, undefined],
          "GET /files/4/waits": [200, {}],
          "GET /files/4/up-next": [200, {}],
          "GET /files/4/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        },
        heard,
        "token",
      ),
      openTogetherSocket: server.openSocket,
    };
    const replace = vi.spyOn(services.navigation, "replace");
    const next = { itemId: 23, groupNumber: 1, numberInGroup: 2, fileId: 4, isPartway: true };
    function Moves(): null {
      useSequenceCommands({
        upNext: { episode: { ...next, positionMs: 1_150_000 }, ordering: "aired" },
        previous: undefined,
        isAutoplayOn: true,
      });
      return null;
    }
    const moving = await mount(withServices(<Moves />, services));
    act(() => {
      document.dispatchEvent(
        new CustomEvent(commandEventName, {
          detail: { command: "next", source: "key" },
          cancelable: true,
        }),
      );
    });
    moving.unmount();
    const route = replace.mock.calls[0]?.[0];
    if (route === undefined) {
      throw new Error("next went nowhere");
    }
    hostSession();
    const hosting = await mount(withServices(<Screen route={route} />, services));
    await settleUntil(() => server.openedCount() === 1);
    await server.accept();
    await server.say({
      type: "welcome",
      deviceId: 999,
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 1,
      isHost: true,
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [{ ...karl, devices: [{ id: 9, role: "video" }] }],
    });
    expect(server.heard).toContainEqual(
      expect.objectContaining({ command: "changeItem", fileId: 4, itemId: 23, positionMs: 0 }),
    );
    hosting.unmount();
  });
});
