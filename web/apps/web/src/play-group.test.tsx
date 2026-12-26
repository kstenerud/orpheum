// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { soloStartWindow } from "@orpheum/sdk/start-window";
import { noRight, startingTuning } from "@orpheum/sdk/together";
import { playedMutedEvent } from "@orpheum/sdk/together-sound";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createNavigation } from "./navigation.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Answers,
  type Heard,
  wordsWithoutChips,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import type { Services } from "./services.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { hideTheDocument, playingVideo } from "./test-hidden.ts";
import { cornerNoteShownMs } from "./corner-note-shown.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";

/** The secret of the link a viewer joins by (D776 §2). */
const linkSecret = "89abcdefghjkmnpqrstvwxyz01234";

const joined = {
  sessionId: 1,
  memberId: 2,
  membershipCredential: "viewer-credential",
  locator: "viewer-locator",
};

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

/** The core's answers on the viewer's playback "t": its reports, and its interest (§4 B6). */
const onThePlayback: Answers = {
  "POST /playback/t/report": [204, undefined],
  "PUT /playback/t/wants": [204, null],
};

/**
 * The viewer's page at address, served by answers and a fake Watch Together server; the reports its
 * player sends on the playback "t" taken, as a person's own play's are (useGroupFilmPlayback).
 */
function viewerServices(
  address: string,
  answers: Answers,
  token?: string,
): {
  services: ReturnType<typeof servedBy>;
  heard: Heard[];
  server: FakeTogetherServer;
  place: ReturnType<typeof fakePlace>;
} {
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const place = fakePlace(address);
  return {
    services: {
      ...servedBy({ ...iceOfSessionOne, ...onThePlayback, ...answers }, heard, token),
      navigation: createNavigation(place),
      openTogetherSocket: server.openSocket,
    },
    heard,
    server,
    place,
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a Watch Together viewer's page (D246 §3, §6)", () => {
  it("joins by the link with a name, then shows black until a film is on, asking nothing of its speakers (D336 §4)", async () => {
    const { services, heard, server } = viewerServices(`/t#${linkSecret}`, {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [200, joined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // The product's wordmark heads the join card; the session's page has the bar as its top bar
    // (D752 §4), and no mark of its own.
    const wordmark = (): Element | null =>
      mounted.container.querySelector('img[alt="Orpheum"][src$="orpheum-logo.svg"]');
    expect(wordmark()).not.toBeNull();
    await enter(mounted.container.querySelector("input"), "Gran");
    // A click, as a person's tap: it is the one that lets the film and the voices play with sound.
    await click(buttonWithText(mounted.container, "Join"));
    expect(wordmark()).toBeNull();
    // The form asks the server whether its link admits first, so an out-of-date page reloads
    // before its person types.
    expect(heard).toEqual([
      { methodAndPath: "POST /together/join/check", body: { secret: linkSecret } },
      { methodAndPath: "POST /together/join", body: { secret: linkSecret, name: "Gran" } },
    ]);
    // The secret is spent: it is in neither the address nor the history.
    expect(services.navigation.fragment()).toBe("");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("viewer-credential");
    // With its locator, so a page on a discovery's origin finds the server again without the link.
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("viewer-locator");
    expect(mounted.container.textContent).not.toContain("How does this device play sound?");
    await server.accept();
    expect(server.heard[0]).toMatchObject({
      type: "hello",
      credential: "viewer-credential",
      role: "video",
    });
    await server.say(welcome);
    const stage = mounted.container.querySelector('section[aria-label="The film"]');
    expect(stage).not.toBeNull();
    expect(stage?.querySelector("video")).toBeNull();
    // A guest by link alone waits on their own page too, told for what (VQ193).
    expect(stage?.textContent).toContain("Waiting for the host to start a film.");
    // Who is here and the volumes are the bar's sheet's, as a signed-in guest's (D752 §4): no panel
    // stands under the stage (R57).
    expect(mounted.container.querySelector(".together-panel")).toBeNull();
    expect(mounted.container.querySelector('input[type="range"]')).toBeNull();
    expect(mounted.container.textContent).not.toContain("Sign out");
    mounted.unmount();
  });

  it("notes over the film, for a while, who joins the session, never who was there as it came (D423), nor their leaving, which pops up (D867 §3)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const { services, server } = viewerServices(`/t#${linkSecret}`, {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [200, joined],
      });
      const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      await enter(mounted.container.querySelector("input"), "Gran");
      await click(buttonWithText(mounted.container, "Join"));
      await server.accept();
      await server.say(welcome);
      const note = (): string | undefined =>
        wordsWithoutChips(mounted.container.querySelector(".corner-notes"));
      // Whom a note is about, by their chip before its words (D740 §2).
      const chip = (): string | undefined =>
        mounted.container.querySelector(".corner-notes .person-chip")?.textContent;
      expect(note()).toBeUndefined();
      const anna = { id: 4, name: "Anna", isHost: false, devices: [{ id: 9, role: "video" }] };
      await server.say({ type: "roster", roster: [...welcome.roster, anna] });
      expect([note(), chip()]).toEqual(["Anna joined", "A"]);
      await act(() => vi.advanceTimersByTimeAsync(cornerNoteShownMs));
      expect(note()).toBeUndefined();
      // Her connection lost and back she stays in the roster, no leaving nor joining; her row gone, a
      // pop-up tells her leaving (status-pop-ups.ts).
      for (const roster of [[{ ...anna, devices: [], lostAtMs: 1 }], [anna], []]) {
        await server.say({ type: "roster", roster: [...welcome.roster, ...roster] });
        expect(note()).toBeUndefined();
      }
      expect(chip()).toBeUndefined();
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("notes over the film where the host moved, their leaving and coming back on the device moved to no one's going or coming (D740 §4)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const { services, server } = viewerServices(`/t#${linkSecret}`, {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [200, joined],
      });
      const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      await enter(mounted.container.querySelector("input"), "Gran");
      await click(buttonWithText(mounted.container, "Join"));
      await server.accept();
      await server.say(welcome);
      const note = (): string | undefined =>
        wordsWithoutChips(mounted.container.querySelector(".corner-notes"));
      const [karl, gran] = welcome.roster;
      await server.say({ type: "hostMoved", memberId: 1, device: "the television" });
      await server.say({ type: "roster", roster: [{ ...karl, devices: [] }, gran] });
      expect(note()).toBe("Karl moved to the television");
      expect(mounted.container.querySelector(".corner-notes .person-chip")?.textContent).toBe("K");
      await act(async () => {
        vi.advanceTimersByTime(cornerNoteShownMs);
        await Promise.resolve();
      });
      await server.say({ type: "roster", roster: welcome.roster });
      expect(note()).toBeUndefined();
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells the session its page waits on nothing once it has had its tap: there are no speakers to choose (D336 §4)", async () => {
    const { services, server } = viewerServices(`/t#${linkSecret}`, {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [200, joined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await enter(mounted.container.querySelector("input"), "Gran");
    await click(buttonWithText(mounted.container, "Join"));
    await server.accept();
    await server.say(welcome);
    const standings = (): unknown[] =>
      server.heard.filter((each) => each["type"] === "standing").map((each) => each["standing"]);
    expect(standings()).toEqual([]);
    mounted.unmount();
  });

  it("shows a viewer no choice of how this browser makes sound under the film (D336 §4), nor its sound timing, which its Sound menu holds (the owner, 2026-11-26)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5 },
    });
    expect(mounted.container.querySelector("video")).not.toBeNull();
    expect(mounted.container.textContent).not.toContain("Sound on this device");
    expect(mounted.container.querySelector(".setting-line")).toBeNull();
    expect(buttonWithText(mounted.container, "Change")).toBeUndefined();
    mounted.unmount();
  });

  it("pauses at once as its group pauses though its page is hidden, as a computer's hidden page plays on (the owner, 2026-10-28)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    const playing = { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 };
    await server.say({ type: "group", seq: 2, group: playing });
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no film shown");
    }
    const isPaused = playingVideo(video, 70);
    const show = hideTheDocument();
    try {
      const pausedGroup = { ...playing, state: "paused", event: "paused", byMemberId: 1 };
      await server.say({ type: "group", seq: 3, group: pausedGroup });
      expect(isPaused()).toBe(true);
    } finally {
      show();
      mounted.unmount();
    }
  });

  it("plays the film the host puts on, asked for by the membership, and names who did it", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, heard, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    // Nothing is asked of how it makes sound (D336 §4).
    expect(mounted.container.textContent).not.toContain("How does this device play sound?");
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: {
        state: "paused",
        positionMs: 2_472_000,
        rate: 1,
        fileId: 5,
        event: "paused",
        byMemberId: 1,
      },
    });
    expect(heard).toEqual([
      // The voice's relay servers, as the page's one connection is welcomed.
      { methodAndPath: "GET /together/1/ice", body: undefined },
      {
        methodAndPath: "POST /together/playback",
        body: {
          playableFormats: services.playableFormats(),
          // A guest who kept no sound of their own (D598 §2), at its paused group (D628 §4).
          ...{ soundRangeMode: "full", isDialogueBoostOn: false, startPointMs: 2_472_000 },
          ...soloStartWindow,
        },
      },
    ]);
    expect(mounted.container.querySelector("video")?.getAttribute("src")).toBe(
      "/api/v1/bytes/media/direct/abc",
    );
    expect(mounted.container.textContent).toContain("Karl paused at 41:12");
    // In the own Play page's frame, its own main, the film and its controls straight in it, and no
    // name drawn over the film, as the own Play page draws none off a television (P4,
    // ui-duplicates-audit-2026-12-23.md): the page's heading is said and not shown.
    const frame = mounted.container.querySelector("main.app-shell__main > section.play");
    expect(frame?.querySelector(":scope > .film-player__stage video")).not.toBeNull();
    expect(mounted.container.querySelector(".together-viewer")).toBeNull();
    expect(mounted.container.querySelector(".together-viewer__title")).toBeNull();
    expect(mounted.container.querySelector("main p")?.textContent ?? "").not.toContain(
      "Metropolis",
    );
    mounted.unmount();
  });

  it("gives a viewer the player's controls their link allows, and full screen however it is (D271 §4)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const shown: string[] = [];
    for (const rights of [
      { canPlayPause: false, canSeek: false },
      { canPlayPause: true, canSeek: false },
    ]) {
      const { services, server } = viewerServices("/together", {
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
      });
      const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      // A guest back in the session taps through its first page (TapToContinue).
      await click(buttonWithText(mounted.container, "Tap to continue"));
      await server.accept();
      await server.say({ ...welcome, rights: { canNext: false, ...rights } });
      await server.say({
        type: "group",
        seq: 2,
        group: {
          state: "paused",
          positionMs: 0,
          rate: 1,
          fileId: 5,
          event: "paused",
          byMemberId: 1,
        },
      });
      const video = mounted.container.querySelector("video");
      const fullscreen = buttonNamed(mounted.container, "Full screen");
      const play = buttonNamed(mounted.container, "Play");
      shown.push(
        `controls: ${String(video?.controls)}, play: ${String(play !== undefined)}, full screen: ${String(fullscreen !== undefined)}`,
      );
      const stage = video?.closest(".film-player__stage");
      if (video !== null && stage instanceof HTMLElement && fullscreen !== undefined) {
        // The page goes full screen, as the Play page's does, the stage filling it with Tap for
        // sound over the film, never the video alone (the owner, Firefox on Android, 2026-11-07).
        const askedOfVideo = vi.fn(() => Promise.resolve());
        const askedOfPage = vi.fn(() => Promise.resolve());
        video.requestFullscreen = askedOfVideo;
        document.documentElement.requestFullscreen = askedOfPage;
        await click(fullscreen);
        expect(askedOfPage).toHaveBeenCalled();
        expect(askedOfVideo).not.toHaveBeenCalled();
        Reflect.deleteProperty(document.documentElement, "requestFullscreen");
      }
      mounted.unmount();
    }
    // The Play page's controls, never the browser's (D555 §8), with only what the link allows:
    // watching only, play would offer what the group undoes; full screen is every viewer's.
    expect(shown).toEqual([
      "controls: false, play: false, full screen: true",
      "controls: false, play: true, full screen: true",
    ]);
  });

  it("offers Up next near the film's end to a viewer whose link lets them put it on, and puts it on for everyone; none to one whose link does not (D471 §2)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const upNext = {
      episode: { itemId: 9, name: "Bag", groupNumber: 1, numberInGroup: 3, fileId: 6 },
      ordering: "aired",
      isOnlyGroup: false,
    };
    const shown: string[] = [];
    for (const canNext of [true, false]) {
      const { services, heard, server } = viewerServices("/together", {
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
        "GET /together/up-next": [200, { upNext }],
      });
      const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      await click(buttonWithText(mounted.container, "Tap to continue"));
      await server.accept();
      await server.say({ ...welcome, rights: { canPlayPause: true, canSeek: true, canNext } });
      await server.say({
        type: "group",
        seq: 2,
        group: {
          state: "paused",
          positionMs: 1_185_000,
          rate: 1,
          fileId: 5,
          event: "paused",
          byMemberId: 1,
        },
      });
      const video = mounted.container.querySelector("video");
      if (video !== null) {
        Object.defineProperty(video, "duration", { configurable: true, get: () => 1200 });
        video.currentTime = 1185;
      }
      await fire(video, new Event("timeupdate"));
      const offer =
        mounted.container.querySelector<HTMLButtonElement>(".offer-card__take") ?? undefined;
      expect(offer?.textContent ?? "· Bag").toContain("· Bag");
      shown.push(
        `canNext ${String(canNext)}: offered ${String(offer !== undefined)}, asked ${String(
          heard.some((each) => each.methodAndPath === "GET /together/up-next"),
        )}`,
      );
      if (offer !== undefined) {
        await click(offer);
      }
      expect(server.heard.filter((message) => message["type"] === "command")).toEqual(
        canNext ? [expect.objectContaining({ type: "command", command: "next" })] : [],
      );
      mounted.unmount();
    }
    expect(shown).toEqual([
      "canNext true: offered true, asked true",
      "canNext false: offered false, asked false",
    ]);
  });

  it("offers a follower whose link gives seeking Skip intro, which seeks the group, no commercial skipping itself under the host, and Up next from the credits in Skip credits' place (the owner, 2026-12-23; D139)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const upNext = {
      episode: { itemId: 9, name: "Bag", groupNumber: 1, numberInGroup: 3, fileId: 6 },
      ordering: "aired",
      isOnlyGroup: false,
    };
    const segments: ReturnType<typeof directDecision>["segments"] = [
      { type: "intro", startMs: 60_000, endMs: 90_000 },
      { type: "commercial", startMs: 300_000, endMs: 330_000 },
      { type: "credits", startMs: 1_100_000, endMs: 1_200_000 },
    ];
    const { services, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis", segments })],
      "GET /together/up-next": [200, { upNext }],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say({
      ...welcome,
      rights: { canPlayPause: true, canSeek: true, canNext: true },
    });
    const paused = { state: "paused", positionMs: 70_000, rate: 1, fileId: 5 };
    const event = { event: "paused", byMemberId: 1 };
    await server.say({ type: "group", seq: 2, group: { ...paused, ...event } });
    const video = mounted.container.querySelector("video");
    expect(video).not.toBe(null);
    if (video !== null) {
      Object.defineProperty(video, "duration", { configurable: true, get: () => 1200 });
      // Loaded where it stands, as the skip waits for (segments.tsx).
      Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
    }
    const standAt = async (positionSeconds: number): Promise<void> => {
      if (video !== null) {
        video.currentTime = positionSeconds;
      }
      await fire(video, new Event("timeupdate"));
    };
    await standAt(70);
    // Heard again loaded where it stands, the follower in step; pressed, Skip's seek is the group's.
    await server.say({ type: "group", seq: 3, group: paused });
    await click(buttonWithText(mounted.container, "Skip intro"));
    expect(video?.currentTime).toBe(90);
    await fire(video, new Event("seeking"));
    const isSeek = (message: Record<string, unknown>) => message["command"] === "seek";
    await settleUntil(() => server.heard.some(isSeek));
    expect(server.heard.filter(isSeek)).toEqual([expect.objectContaining({ positionMs: 90_000 })]);
    await standAt(310);
    expect(video?.currentTime).toBe(310);
    await standAt(1150);
    expect(mounted.container.querySelector(".offer-card__take")?.textContent).toContain("· Bag");
    expect(mounted.container.textContent).not.toContain("Skip");
    mounted.unmount();
  });

  it("draws ⏮ and ⏭ beside Full screen for a viewer whose link lets them put the episode before or after on, each where there is one, and puts it on for everyone; none to one whose link does not (D471)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const upNext = {
      episode: { itemId: 9, name: "Bag", groupNumber: 1, numberInGroup: 3, fileId: 6 },
      ordering: "aired",
      isOnlyGroup: false,
    };
    const previous = { itemId: 7, name: "Pilot", groupNumber: 1, numberInGroup: 1, fileId: 4 };
    const shown: string[] = [];
    for (const [canNext, around] of [
      [true, { upNext, previous }],
      [true, { upNext }],
      [true, { previous }],
      [false, { upNext, previous }],
    ] as const) {
      const { services, heard, server } = viewerServices("/together", {
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
        "GET /together/up-next": [200, around],
      });
      const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      await click(buttonWithText(mounted.container, "Tap to continue"));
      await server.accept();
      await server.say({ ...welcome, rights: { canPlayPause: true, canSeek: true, canNext } });
      await server.say({
        type: "group",
        seq: 2,
        group: { state: "playing", positionMs: 60_000, rate: 1, fileId: 5 },
      });
      // The Play page's own controls draw them, over the film or under it (D555 §8).
      const names = [...mounted.container.querySelectorAll(":is(button, [role=button])")]
        .map((each) => each.getAttribute("aria-label") ?? each.textContent)
        .filter((name) => ["Previous episode", "Next episode", "Full screen"].includes(name));
      for (const name of ["Previous episode", "Next episode"]) {
        const move = buttonNamed(mounted.container, name);
        if (move !== undefined) {
          await click(move);
        }
      }
      const commands = server.heard
        .filter((message) => message["type"] === "command")
        .map((message) => String(message["command"]));
      const isAsked = heard.some((each) => each.methodAndPath === "GET /together/up-next");
      shown.push(
        `canNext ${String(canNext)}, ${Object.keys(around).join(" and ")}: ${names.join(", ")}; sent ${
          commands.length === 0 ? "nothing" : commands.join(", ")
        }; asked ${String(isAsked)}`,
      );
      mounted.unmount();
    }
    expect(shown).toEqual([
      "canNext true, upNext and previous: Previous episode, Next episode, Full screen; sent previous, next; asked true",
      "canNext true, upNext: Next episode, Full screen; sent next; asked true",
      "canNext true, previous: Previous episode, Full screen; sent previous; asked true",
      "canNext false, upNext and previous: Full screen; sent nothing; asked false",
    ]);
  });

  it("offers the sound at a tap when the browser would only play the film muted", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    const video = mounted.container.querySelector("video");
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    // The follower found the browser refusing the film's sound, and plays it muted.
    if (video !== null) {
      video.muted = true;
    }
    await fire(video, new Event(playedMutedEvent));
    await click(buttonWithText(mounted.container, "Click to turn the sound on"));
    expect(video?.muted).toBe(false);
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    mounted.unmount();
  });

  it("turns the film's sound on at a tap anywhere on the page, as the voices' tap is too (the owner, 2026-10-13)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    const video = mounted.container.querySelector("video");
    if (video !== null) {
      video.muted = true;
    }
    await fire(video, new Event(playedMutedEvent));
    await click(mounted.container.querySelector(".together-viewer__heading"));
    expect(video?.muted).toBe(false);
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    mounted.unmount();
  });

  it("covers the page of a guest back in their session with who invited them until a tap, and plays the film in the video that tap readied (the owner, 2026-10-13)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const viewer = viewerServices("/together", {
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
    });
    const { server } = viewer;
    const sockets: number[] = [];
    const services: Services = {
      ...viewer.services,
      openTogetherSocket: (...opening) => {
        sockets.push(sockets.length);
        return viewer.services.openTogetherSocket(...opening);
      },
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await server.accept();
    await server.say(welcome);
    const overlay = (): Element | null =>
      mounted.container.querySelector(".together-viewer__continue");
    expect(overlay()?.textContent).toContain("Karl invited you to watch together.");
    // It says how it came to be shown, so a guest asked straight after their Join says why.
    expect(server.heard).toContainEqual(
      expect.objectContaining({
        type: "note",
        note: {
          kind: "continueAsked",
          why: "navigate",
          page: expect.stringMatching(/^loadedMsAgo=\d+ joinedHere=false$/u) as unknown,
        },
      }),
    );
    // As a page of its own: no film, no voices, until the tap.
    const film = (): Element | null =>
      mounted.container.querySelector('section[aria-label="The film"]');
    expect(film()).toBeNull();
    expect(sockets).toHaveLength(1);
    /** Whether the voice has begun: it asks for its relay's servers as it does. */
    const hasVoiceBegun = (): boolean =>
      viewer.heard.some((each) => each.methodAndPath === "GET /together/1/ice");
    expect(hasVoiceBegun()).toBe(false);
    const tappedVideos: HTMLMediaElement[] = [];
    const muting = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted");
    Object.defineProperty(HTMLMediaElement.prototype, "muted", {
      ...muting,
      set(this: HTMLMediaElement, isMuted: boolean) {
        tappedVideos.push(this);
        muting?.set?.call(this, isMuted);
      },
    });
    try {
      await click(buttonWithText(mounted.container, "Tap to continue"));
    } finally {
      Object.defineProperty(HTMLMediaElement.prototype, "muted", muting ?? {});
    }
    expect(overlay()).toBeNull();
    expect(film()).not.toBeNull();
    // The voice begins on the page's one connection, opening none of its own.
    await settleUntil(hasVoiceBegun);
    expect(sockets).toHaveLength(1);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    const video = mounted.container.querySelector("video");
    expect(video).not.toBeNull();
    expect(tappedVideos.length).toBeGreaterThan(0);
    expect(tappedVideos.every((tapped) => tapped === video)).toBe(true);
    mounted.unmount();
  });

  it("takes the Join's tap as the one that lets the film play with sound, and asks for no other", async () => {
    const { services, server } = viewerServices(`/t#${linkSecret}`, {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [200, joined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await enter(mounted.container.querySelector("input"), "Gran");
    await click(buttonWithText(mounted.container, "Join"));
    await server.accept();
    await server.say(welcome);
    expect(mounted.container.querySelector(".together-viewer__continue")).toBeNull();
    mounted.unmount();
  });

  it("takes the Join's submitting as the tap, as an iPhone's keyboard Go submits it, and asks for no other", async () => {
    const { services, server } = viewerServices(`/t#${linkSecret}`, {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [200, joined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    await server.accept();
    await server.say(welcome);
    expect(mounted.container.querySelector(".together-viewer__continue")).toBeNull();
    mounted.unmount();
  });

  it("asks for a tap over the black stage while the voices wait for one, as after a phone call took the sound", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const viewer = viewerServices("/together", {});
    const devices = viewer.services.voiceDevices();
    const services = {
      ...viewer.services,
      voiceDevices: () => ({ ...devices, isWaitingForATap: () => true }),
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await viewer.server.accept();
    await viewer.server.say(welcome);
    const stage = mounted.container.querySelector(".film-player__stage--empty");
    // The voices' ask wins over the sound's, as its tap turns the sound on too (D538 §1).
    const asks = [...mounted.container.querySelectorAll(":is(button, [role=button])")].filter(
      (each) => each.textContent === "Tap to hear everyone's voices",
    );
    // Asked over the stage alone, not again among the voice's controls.
    expect(asks).toHaveLength(1);
    expect(stage?.contains(asks[0] ?? null)).toBe(true);
    expect(buttonWithText(mounted.container, "Click to turn the sound on")).toBeUndefined();
    mounted.unmount();
  });

  it("tells a viewer the player's own words when the film fails, asking nothing of the host's file", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, heard, server } = viewerServices("/together", {
      "POST /together/playback": [200, directDecision()],
      "GET /files/5/availability": [200, {}],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5 },
    });
    await fire(mounted.container.querySelector("video"), new Event("error"));
    // Nothing of the host's file: only the voice's relay servers, as its connection is welcomed.
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "GET /together/1/ice",
      "POST /together/playback",
    ]);
    mounted.unmount();
  });
});
