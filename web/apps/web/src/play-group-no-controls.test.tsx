// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNavigation } from "./navigation.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { buttonWithText, click, fire, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { playingVideo } from "./test-hidden.ts";
import { heldUpright } from "./test-castee.tsx";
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

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/**
 * What the guest's page sends, and whether its player is paused after, when its own player is played
 * from outside the page while the group is paused, the guest's link giving rights.
 */
async function playedFromOutside(rights: {
  canPlayPause: boolean;
  canSeek: boolean;
}): Promise<{ commands: unknown[]; isPausedAfter: boolean }> {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const server = fakeTogetherServer();
  const services = {
    ...servedBy(
      {
        ...iceOfSessionOne,
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
      },
      [],
    ),
    navigation: createNavigation(fakePlace("/together")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say({ ...welcome, rights: { canNext: false, ...rights } });
  await server.say({
    type: "group",
    seq: 2,
    group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
  });
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("the guest's page drew no player");
  }
  const isPaused = playingVideo(video, 0);
  video.pause();
  await fire(video, new Event("seeked"));
  // The AirPlay device's remote: a play the page did not make and cannot mark, its person's there
  // (D630 §1); on the page itself an unmarked play is its device's, and is undone.
  Object.defineProperty(video, "webkitCurrentPlaybackTargetIsWireless", {
    value: true,
    configurable: true,
  });
  await video.play();
  await fire(video, new Event("play"));
  const commands = server.heard.filter((message) => message["type"] === "command");
  const isPausedAfter = isPaused();
  mounted.unmount();
  return { commands, isPausedAfter };
}

// AirPlay is offered to a guest by link whatever their link's controls (D520 §2): a press on the
// AirPlay device, the phone's lock screen or Safari's own controls reaches the guest's page as its own
// player's move, which it cannot tell from any other.
describe("a Watch Together guest's page, its player moved from outside it (D520 §2)", () => {
  it("sends no command and pauses again where the group is when the guest's link gives no controls", async () => {
    expect(await playedFromOutside({ canPlayPause: false, canSeek: false })).toEqual({
      commands: [],
      isPausedAfter: true,
    });
  });

  it("sends the play as the group's when the guest's link gives play and pause, as before", async () => {
    expect(await playedFromOutside({ canPlayPause: true, canSeek: false })).toEqual({
      commands: [expect.objectContaining({ type: "command", command: "play" })],
      isPausedAfter: false,
    });
  });
});

describe("a Watch Together guest given control as they watch (R24, D752 §7)", () => {
  it("tells them they can now control playback as the host gives it, and nothing at a join with none", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
          // A film, which nothing follows: asked once the guest may put on the next.
          "GET /together/up-next": [200, {}],
        },
        [],
      ),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    expect(mounted.container.querySelector("video")).not.toBeNull();
    expect(currentNotice()).toBeUndefined();
    const given = { canPlayPause: true, canSeek: true, canNext: true };
    await server.say({
      type: "roster",
      seq: 3,
      roster: [welcome.roster[0], { ...welcome.roster[1], rights: given }],
    });
    const told = currentNotice();
    expect(told?.text).toBe("You can now control playback");
    if (told !== undefined) {
      dismissNotice(told);
    }
    mounted.unmount();
  });
});

/** A guest's page by link, their link giving rights, the group's film 5 paused under it. */
async function onTheGuestsFilm(rights: {
  canPlayPause: boolean;
  canSeek: boolean;
}): Promise<Mounted> {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const server = fakeTogetherServer();
  const services = {
    ...servedBy(
      {
        ...iceOfSessionOne,
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
      },
      [],
    ),
    navigation: createNavigation(fakePlace("/together")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say({ ...welcome, rights: { canNext: false, ...rights } });
  await server.say({
    type: "group",
    seq: 2,
    group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
  });
  if (mounted.container.querySelector("video") === null) {
    throw new Error("the guest's page drew no player");
  }
  return mounted;
}

const hostControls = "The host controls the film for everyone.";

/** The line saying the host controls the film, where the page draws it. */
function hostControlsLine(page: Element): Element | undefined {
  return [...page.querySelectorAll("p")].find((each) => each.textContent === hostControls);
}

// D774 §7: a guest's player is the one player, its notes for testing in ⚙'s For testers as the Play
// page's are, and a line saying who controls it where the guest's link gives no play and pause, with
// the player's controls: in the overlay, which full screen keeps, and in the bar under it upright.
describe("a Watch Together guest's player, the one player (D774 §7)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says the host controls the film in the overlay, under its way up, where the guest's link gives no play and pause", async () => {
    const mounted = await onTheGuestsFilm({ canPlayPause: false, canSeek: false });
    const line = hostControlsLine(mounted.container);
    expect(line?.closest(".player-overlay__heading")).not.toBeNull();
    expect(mounted.container.textContent.split(hostControls)).toHaveLength(2);
    mounted.unmount();
  });

  it("says it with the bar under the picture held upright, where no overlay is drawn", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const mounted = await onTheGuestsFilm({ canPlayPause: false, canSeek: false });
    expect(mounted.container.querySelector(".player-overlay")).toBeNull();
    expect(mounted.container.querySelector(".page-controls")).not.toBeNull();
    expect(hostControlsLine(mounted.container)).toBeDefined();
    mounted.unmount();
  });

  it("draws no pad under the picture held upright where the guest's link gives no button to press, and the pad where it gives play and pause (the owner, 2026-12-21)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const none = await onTheGuestsFilm({ canPlayPause: false, canSeek: false });
    expect(none.container.querySelector(".page-controls")).not.toBeNull();
    expect(none.container.querySelector(".remote-pad")).toBeNull();
    none.unmount();
    const playing = await onTheGuestsFilm({ canPlayPause: true, canSeek: false });
    expect(playing.container.querySelector(".remote-pad")).not.toBeNull();
    playing.unmount();
  });

  it("says nothing of who controls it where the guest's link gives play and pause, on its side or upright", async () => {
    const onItsSide = await onTheGuestsFilm({ canPlayPause: true, canSeek: false });
    expect(onItsSide.container.querySelector(".player-overlay")).not.toBeNull();
    expect(onItsSide.container.textContent).not.toContain(hostControls);
    onItsSide.unmount();
    vi.stubGlobal("matchMedia", heldUpright);
    const upright = await onTheGuestsFilm({ canPlayPause: true, canSeek: false });
    expect(upright.container.textContent).not.toContain(hostControls);
    upright.unmount();
  });

  it("keeps the film's tracks in For testers, out of view under the film", async () => {
    const mounted = await onTheGuestsFilm({ canPlayPause: false, canSeek: false });
    const heading = [...mounted.container.querySelectorAll("p")].find(
      (each) => each.textContent === "Tracks:",
    );
    expect(heading).toBeDefined();
    expect(heading?.closest(".for-testers")).not.toBeNull();
    expect(heading?.closest("[hidden]")).not.toBeNull();
    mounted.unmount();
  });
});
