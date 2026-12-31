// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { OwnSession } from "@orpheum/sdk/live-messages";
import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act, useMemo, type JSX } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { PlaysAlong } from "./cast-receiver.tsx";
import { LiveContext, useLive } from "./page-live.ts";
import { mount, servedBy } from "./test-dom.tsx";
import { fakePlace, steppingLater, withServices } from "./test-services.tsx";
import { tabStorage } from "./browser-storage.ts";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { forgetMembership } from "./together-storage.ts";
import type { Services } from "./services.ts";
import { createNavigation } from "./navigation.ts";
import {
  isSessionPanelOpen,
  openedNow,
  useClosesThePanelAsThePageMoves,
} from "./session-panel-open.ts";
import { HAVE_ENOUGH_DATA } from "@orpheum/sdk/media-element";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const own: OwnSession = { sessionId: 4, membershipCredential: "own-credential" };

/** The page's live connection as it is, saying it was handed the device's own session. */
function HandedItsOwn(props: { readonly children: JSX.Element }): JSX.Element {
  const live = useLive();
  const handed = useMemo(() => ({ ...live, ownSession: own }), [live]);
  return <LiveContext value={handed}>{props.children}</LiveContext>;
}

/** What every page but one standing alone keeps of the panel: closed as the page moves. */
function ClosesThePanelAsThePageMoves(): null {
  useClosesThePanelAsThePageMoves();
  return null;
}

/** A video playing, which pauses as told, saying so as a browser's does. */
function playingVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  let isPaused = false;
  Object.defineProperty(video, "paused", { get: () => isPaused });
  video.pause = (): void => {
    isPaused = true;
    video.dispatchEvent(new Event("pause"));
  };
  return video;
}

/** File 5's Play page's companion, signed in, handed the device's own session; its session server. */
async function playedAlone(
  video: HTMLVideoElement,
  navigation?: Services["navigation"],
): Promise<{
  readonly server: ReturnType<typeof fakeTogetherServer>;
  readonly unmount: () => void;
  readonly services: Services;
}> {
  const server = fakeTogetherServer();
  const services = {
    ...servedBy({ ...iceOfSessionOne }, [], "token"),
    openTogetherSocket: server.openSocket,
    ...(navigation === undefined ? {} : { navigation }),
  };
  const mounted = await mount(
    withServices(
      <HandedItsOwn>
        <>
          <ClosesThePanelAsThePageMoves />
          <PlaysAlong
            receiving={undefined}
            fileId={5}
            video={video}
            startPositionMs={0}
            cannotKeepUp={undefined}
            hasNext={false}
            delivery="direct"
            playbackId={12}
          />
        </>
      </HandedItsOwn>,
      services,
    ),
  );
  await server.accept();
  return { server, unmount: mounted.unmount, services };
}

/** The own session's welcome, its group as given. */
function welcome(fileId: number): Record<string, unknown> {
  return {
    type: "welcome",
    deviceId: 9,
    rights: noRight,
    tuning: startingTuning,
    seq: 1,
    sessionId: own.sessionId,
    memberId: 1,
    isHost: true,
    group: { state: fileId === 0 ? "idle" : "playing", positionMs: 0, rate: 1, fileId },
    roster: [{ id: 1, name: "Karl", isHost: true, devices: [{ id: 9, role: "video" }] }],
  };
}

describe("the Play page's film played alone through the device's own session (D829)", () => {
  it("attaches its video by the credential the live connection was handed and puts its film on (D829 §1)", async () => {
    const { server, unmount } = await playedAlone(playingVideo());
    await server.say(welcome(0));
    expect(server.heard).toContainEqual(
      expect.objectContaining({
        type: "hello",
        credential: own.membershipCredential,
        role: "video",
      }),
    );
    expect(server.heard).toContainEqual(
      expect.objectContaining({ command: "changeItem", fileId: 5 }),
    );
    unmount();
  });

  it("leaves the own session unused while the tab hosts Watch Together, whose session its video leads (D829 §11)", async () => {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId: 3, credential: "host-credential" }),
    );
    const { server, unmount } = await playedAlone(playingVideo());
    expect(server.openedCount()).toBe(1);
    expect(server.heard).not.toContainEqual(
      expect.objectContaining({ credential: own.membershipCredential }),
    );
    unmount();
  });

  it("says no playback in its own session, nor in the Watch Together session it hosts: a castee alone says one, in its cast's (D905 §3)", async () => {
    for (const isHosting of [false, true]) {
      window.sessionStorage.clear();
      if (isHosting) {
        window.sessionStorage.setItem(
          "orpheum.together.host",
          JSON.stringify({ sessionId: 3, credential: "host-credential" }),
        );
      }
      const { server, unmount } = await playedAlone(playingVideo());
      await server.say({ ...welcome(5), sessionId: isHosting ? 3 : own.sessionId });
      await act(() => Promise.resolve());
      const states = server.heard.filter((each) => each["type"] === "state");
      expect(states, `hosting: ${String(isHosting)}`).not.toHaveLength(0);
      expect(
        states.filter((each) => "playback" in each),
        `hosting: ${String(isHosting)}`,
      ).toEqual([]);
      unmount();
    }
  });

  it("pauses and lets the session go once another tab of the device puts another film on in its place, telling it nothing (D829 §3)", async () => {
    const video = playingVideo();
    const { server, unmount } = await playedAlone(video);
    await server.say(welcome(5));
    const heardBefore = server.heard.length;
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 6 },
    });
    await act(() => Promise.resolve());
    expect(video.paused).toBe(true);
    expect(server.heard.slice(heardBefore)).not.toContainEqual(
      expect.objectContaining({ command: "pause" }),
    );
    unmount();
  });

  it("takes a pause nothing marked for its person's, the device alone in its session, and pauses its group (D840 §1)", async () => {
    const video = playingVideo();
    Object.defineProperty(video, "readyState", { get: () => HAVE_ENOUGH_DATA });
    const { server, unmount } = await playedAlone(video);
    // Its session names it the leader, the one player in it.
    await server.say({
      ...welcome(5),
      roster: [
        { id: 1, name: "Karl", isHost: true, devices: [{ id: 9, role: "video", isLeader: true }] },
      ],
    });
    video.dispatchEvent(new Event("seeked")); // its own seek to the group's position
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
    video.pause();
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(server.heard).toContainEqual(expect.objectContaining({ command: "pause" }));
    unmount();
  });

  it("pauses and goes home once another device of the person's takes its film over, saying which (D872 §5)", async () => {
    const video = playingVideo();
    const { server, unmount, services } = await playedAlone(video);
    services.navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
    await server.say(welcome(5));
    await server.say({ type: "ended", reason: "movedAway", device: "Mac-Chrome" });
    await act(() => Promise.resolve());
    expect(video.paused).toBe(true);
    expect(services.navigation.route().screen).toBe("home");
    expect(isSessionPanelOpen()).toBe(true);
    unmount();
  });

  it("offers Take back of the session its film went into, where the device that took it over hosts one (D875 §6)", async () => {
    const video = playingVideo();
    const { server, unmount, services } = await playedAlone(video);
    services.navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
    await server.say(welcome(5));
    await server.say({ type: "ended", reason: "movedAway", device: "Phone", sessionId: 12 });
    await act(() => Promise.resolve());
    expect(services.navigation.route().screen).toBe("home");
    expect(openedNow()?.takenOver).toEqual({ sessionId: 12, deviceName: "Phone" });
    unmount();
  });

  it("pauses and goes home once another device takes back the film its hosted session took over, offering Take back of that device's (D875 §6)", async () => {
    const video = playingVideo();
    const { server, unmount, services } = await playedAlone(video);
    services.navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
    await server.say(welcome(5));
    await server.say({ type: "filmTaken", device: "Living room TV", sessionId: 14 });
    await act(() => Promise.resolve());
    expect(video.paused).toBe(true);
    expect(services.navigation.route().screen).toBe("home");
    expect(openedNow()?.takenOver).toEqual({ sessionId: 14, deviceName: "Living room TV" });
    unmount();
  });

  it("keeps the dialog it opens once home, where an entry held over the player is stepped off first (D872 §5)", async () => {
    const later = steppingLater(fakePlace("/"));
    const navigation = createNavigation(later.place, false);
    const { server, unmount } = await playedAlone(playingVideo(), navigation);
    navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
    navigation.holdBack(() => undefined); // as the player answers the browser's Back
    await server.say(welcome(5));
    await server.say({ type: "ended", reason: "movedAway", device: "Mac-Chrome" });
    await act(() => {
      later.settle();
      return Promise.resolve();
    });
    expect(navigation.route().screen).toBe("home");
    expect(isSessionPanelOpen()).toBe(true);
    unmount();
  });

  /** The welcome of an own session holding file 5 for want of a player, a cast's receiver gone with its cast (D375). */
  const heldForWantOfAPlayer = {
    ...welcome(5),
    group: { state: "paused", isHeldPlaying: true, positionMs: 9000, rate: 1, fileId: 5 },
  };

  it("pauses the film its session holds to play on, as it comes back from a cast's end paused, so the hold never plays it (D555 §5, F23)", async () => {
    const { server, unmount } = await playedAlone(document.createElement("video"));
    await server.say(heldForWantOfAPlayer);
    expect(server.heard).toContainEqual(expect.objectContaining({ command: "pause" }));
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "changeItem" }));
    unmount();
  });

  it("leaves the session's hold to play on a film that comes back playing, as this tab's Stop takes it back (D564 §1)", async () => {
    const { server, unmount } = await playedAlone(playingVideo());
    await server.say(heldForWantOfAPlayer);
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "pause" }));
    unmount();
  });

  it("plays the film its session holds paused by its person, as Play opens it again from its title's page (the owner, 2026-12-26)", async () => {
    const { server, unmount } = await playedAlone(playingVideo());
    await server.say({
      ...welcome(5),
      group: { state: "paused", positionMs: 9000, rate: 1, fileId: 5 },
    });
    expect(server.heard).toContainEqual(expect.objectContaining({ command: "play" }));
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "changeItem" }));
    unmount();
  });

  it("leaves paused the film its session holds paused by its person, as it comes back from a cast's end paused (D555 §5)", async () => {
    const { server, unmount } = await playedAlone(document.createElement("video"));
    await server.say({
      ...welcome(5),
      group: { state: "paused", positionMs: 9000, rate: 1, fileId: 5 },
    });
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "play" }));
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "pause" }));
    unmount();
  });

  it("puts its film on from where the video stands, playing, as the Watch Together session it led ends here, not from where its session held it (R25; staging, 2026-12-27)", async () => {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId: 3, credential: "host-credential" }),
    );
    const video = playingVideo();
    Object.defineProperty(video, "readyState", { get: () => 4 }); // HAVE_ENOUGH_DATA
    video.currentTime = 2297;
    const { server, unmount } = await playedAlone(video);
    // Ended here, the page staying (R25).
    await act(() => {
      forgetMembership(tabStorage(), "host");
      return Promise.resolve();
    });
    await server.accept();
    // Its own session held the film where the page began, for want of a player while it hosted.
    await server.say({
      ...welcome(5),
      group: { state: "paused", isHeldPlaying: true, positionMs: 2_236_000, rate: 1, fileId: 5 },
    });
    expect(server.heard).toContainEqual(
      expect.objectContaining({ command: "changeItem", fileId: 5, positionMs: 2_297_000 }),
    );
    expect(server.heard).not.toContainEqual(expect.objectContaining({ command: "pause" }));
    unmount();
  });
});
