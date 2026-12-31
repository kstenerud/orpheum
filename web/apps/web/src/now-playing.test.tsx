// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { deviceFilmReported, thisDeviceKey, putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import type { NavigationForm } from "./navigation-places.ts";
import { currentNotice } from "./notice.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { resumes } from "./router.ts";
import { useFilmInTheBar } from "./play-way-back.ts";
import { forgetTheSession } from "./session-forgetting.ts";
import { isSessionPanelOpen, openSessionPanel } from "./session-panel-open.ts";
import { MeContext } from "./signed-in-me.ts";
import { sending, welcome } from "./test-castee.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  refusal,
  settleUntil,
  type Answer,
  type Answers,
  type Mounted,
} from "./test-dom.tsx";
import * as localDevices from "./test-local-devices.tsx";
import { asked, namedFilm, placeBar, withAGuest, type PlacedBar } from "./test-now-playing.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { heldAnswer } from "./use-resource.ts";

describe("the bar of what plays, idle or playing, its four parts and its pill (D722 §6, D766)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  /** The frame's place for the bar on a page whose live connection has opened; what it asked. */
  async function place(
    answers: Answers = {},
    form: NavigationForm = "rail",
    { page = null, hasFilm = false }: { page?: ReactNode; hasFilm?: boolean } = {},
  ): Promise<PlacedBar> {
    const bar = (
      <MeContext value={localDevices.signedIn}>
        <CastsKeptOnEveryPage />
        <NowPlayingPlace form={form} hasFilm={hasFilm} />
      </MeContext>
    );
    const listed = localDevices.localDevicesAnswer([localDevices.fireTvPlaying(9)]);
    const placed = await placeBar(bar, { ...listed, ...answers }, page);
    mounted = placed.mounted;
    return placed;
  }

  const bar = (): HTMLElement | null =>
    mounted?.container.querySelector<HTMLElement>(".now-playing") ?? null;

  const within = (): HTMLElement => bar() ?? document.createElement("div");

  /** The film row's press: to the player or the remote. */
  const opener = (): HTMLElement | null => within().querySelector(".now-playing__open");
  /** The words of the first element in container that selector matches, if any. */
  const wordsOf = (container: Element, selector: string): string | null | undefined =>
    container.querySelector(selector)?.textContent;

  /** The bar's one pill, where the film plays and whether anyone else watches (D766 §3). */
  const pill = (): HTMLElement | null =>
    within().querySelector<HTMLElement>('.session-chip[aria-label^="Playing and watching: "]');

  /** What the pill says. */
  const pillSays = (): string | null | undefined =>
    pill()?.getAttribute("aria-label")?.replace("Playing and watching: ", "");

  const isIdle = (): boolean => within().classList.contains("now-playing--idle");

  /** The bar once its code has loaded, a cast on: the live connection saying it, its session welcomed. */
  async function casting(
    answers: Answers = {},
    form: NavigationForm = "rail",
    page: ReactNode = null,
  ): Promise<Awaited<ReturnType<typeof place>>> {
    const placed = await place(answers, form, { page });
    await placed.sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say(welcome);
    return placed;
  }

  /** The bar once its code has loaded, this tab hosting session 7, its panel welcomed with roster. */
  async function hosting({
    roster = welcome.roster,
    group = namedFilm,
    form = "rail",
    answers = {},
  }: {
    readonly roster?: typeof welcome.roster | typeof withAGuest;
    readonly group?: Partial<typeof namedFilm> & typeof welcome.group;
    readonly form?: NavigationForm;
    readonly answers?: Answers;
  } = {}): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place(answers, form);
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7, roster, group });
    return placed;
  }

  /** What the session's group plays where nothing plays. */
  const nothingPlays = { ...welcome.group, fileId: 0 };

  /** The dialog a press of opener opened. */
  async function opened(opener: HTMLElement | null): Promise<HTMLDialogElement> {
    await click(opener ?? undefined);
    await settleUntil(() => document.querySelector("dialog[open]") !== null);
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog === null) {
      throw new Error("no dialog opened");
    }
    return dialog;
  }

  it("shows the idle bar, its pill alone, and opens no session, while nothing plays: no cast, a cast no receiver has taken, no session", async () => {
    const { sockets } = await place();
    expect(isIdle()).toBe(true);
    expect(within().getAttribute("aria-label")).toBe("Now playing");
    expect(pillSays()).toBe("On This device · Alone");
    expect(pill()?.classList.contains("session-chip--lit")).toBe(false);
    expect(opener()).toBeNull();
    await sockets.live.say({ type: "sending" });
    expect(isIdle()).toBe(true);
    // Asked of a device that has not said Use yet: its asking is the Cast menu's, no bar's.
    await sockets.live.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(isIdle()).toBe(true);
    expect(sockets.session.openedCount()).toBe(0);
  });

  /**
   * Title 10 as GET /items/{id} answers it, played on this device as file 3 (D787 §1): partway, at
   * 8:20 of 16:40, played once before.
   */
  const titleServed = (over: Record<string, unknown> = {}): Answers => ({
    "GET /items/10": [
      200,
      {
        id: 10,
        kind: "film",
        name: "Metropolis",
        art: {},
        extras: null,
        identificationState: "identified",
        runtimeMs: 1_000_000,
        playCount: 1,
        versions: [{ id: 1, files: [{ id: 3, streams: null, resumePositionMs: 500_000 }] }],
        ...over,
      },
    ],
  });
  const cannotPlay = (reason: string): Answers =>
    titleServed({ unavailable: { nodeName: "nas", reason } });
  /** This device played file 3 of title 10, its play count 1 as it started. */
  const playedHere = (): void => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
  };
  const playOfIdle = (): HTMLElement | null =>
    within().querySelector<HTMLElement>(".now-playing__play");

  it("shows the film this device played on the idle bar, with its place and ▶, an icon with no words, whatever screen is picked (D766 §2, D787 §1)", async () => {
    playedHere();
    const { sockets } = await place(titleServed(), "rail", { hasFilm: true });
    await settleUntil(() => playOfIdle() !== null);
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(within(), ".now-playing__state")).toContain("8:20");
    expect(playOfIdle()?.getAttribute("aria-label")).toBe("Play");
    expect(playOfIdle()?.textContent).toBe("");
    expect(playOfIdle()?.getAttribute("href")).toContain("/play/3");
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => pillSays() === "On Fire TV · Alone");
    expect(playOfIdle()?.getAttribute("aria-label")).toBe("Play");
    expect(isIdle()).toBe(true);
  });

  it("draws an episode on the idle bar by its series' poster, as Home's rows do, never the mark of none (staging, 2026-12-22)", async () => {
    playedHere();
    await place(
      titleServed({
        kind: "episode",
        art: { posterSha256: "cc20" },
        episode: {
          seriesId: 20,
          seriesName: "Its series",
          seasonNumber: 6,
          episodeNumber: 16,
        },
      }),
      "rail",
      { hasFilm: true },
    );
    await settleUntil(() => playOfIdle() !== null);
    await settleUntil(() => within().querySelector(".now-playing__thumb img") !== null);
    expect(within().querySelector(".now-playing__thumb img")?.getAttribute("src")).toContain(
      "/bytes/art/cc20/",
    );
  });

  // D773 §1: no picture-in-picture in any browser until it is redesigned, a computer's Chrome too.
  it("opens the device's film's Play page by the idle bar's ▶ on a computer whose browser has a window of the page's own, opening none (D773 §1)", async () => {
    const requestWindow = vi.fn(async () => await Promise.resolve(window));
    Object.defineProperty(window, "documentPictureInPicture", {
      configurable: true,
      value: { requestWindow },
    });
    Object.defineProperty(document, "pictureInPictureEnabled", { value: true, configurable: true });
    try {
      playedHere();
      const { services } = await place(titleServed(), "rail", { hasFilm: true });
      await settleUntil(() => playOfIdle() !== null);
      await click(playOfIdle() ?? undefined);
      const route = services.navigation.route();
      expect(route).toEqual({ screen: "play", fileId: 3, itemId: 10, start: resumes });
      expect(requestWindow).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(window, "documentPictureInPicture");
      Reflect.deleteProperty(document, "pictureInPictureEnabled");
    }
  });

  it.each([
    ["can no longer play, its folder missing", cannotPlay("rootMissing")],
    ["was finished since it started, here or elsewhere", titleServed({ playCount: 2 })],
    ["is gone", { "GET /items/10": refusal(404, "notFound") }],
  ] as const)(
    "drops the device's film from the bar as it is next drawn where the server says it %s (D787 §1)",
    async (_why, answers) => {
      playedHere();
      await place(answers, "rail", { hasFilm: true });
      await settleUntil(() => readDeviceFilm() === undefined);
      expect(playOfIdle()).toBeNull();
      expect(within().querySelector(".now-playing__title")).toBeNull();
    },
  );

  it("keeps the device's film in the bar where the server says only that its node is away, as one just restarted does (D787 §13)", async () => {
    playedHere();
    await place(cannotPlay("nodeAway"), "rail", { hasFilm: true });
    await settleUntil(() => playOfIdle() !== null);
    expect(readDeviceFilm()?.fileId).toBe(3);
  });

  it("shows no film where this device played none, whatever the server played last elsewhere (D787 §1)", async () => {
    const { heard } = await place(titleServed(), "rail", { hasFilm: true });
    expect(playOfIdle()).toBeNull();
    expect(heard.some((request) => request.methodAndPath === "GET /home")).toBe(false);
  });

  it("shows another tab's film as it starts it, by the storage event (D787 §2)", async () => {
    await place(titleServed(), "rail", { hasFilm: true });
    expect(playOfIdle()).toBeNull();
    window.localStorage.setItem(thisDeviceKey, JSON.stringify({ fileId: 3, itemId: 10 }));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: thisDeviceKey }));
    });
    await settleUntil(() => playOfIdle() !== null);
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
  });

  it("empties the bar of the device's film as its session is forgotten, at a sign-out (D787 §2)", async () => {
    playedHere();
    await place(titleServed(), "rail", { hasFilm: true });
    await settleUntil(() => playOfIdle() !== null);
    act(forgetTheSession);
    await settleUntil(() => playOfIdle() === null);
    expect(readDeviceFilm()).toBeUndefined();
  });

  /** The Play page of file 3 of title 10, opened from Home, as PlayerView hands the bar its way back. */
  function PlayPageOfFile3(): null {
    const crumbs = [{ label: "Home", to: { screen: "home" } as const, isIt: () => false }];
    // The bar holds the film already (playedHere): the page hands it only its way back.
    useFilmInTheBar(
      { fileId: 3, itemId: 10 },
      { crumbs, here: "Metropolis" },
      { isPlayedHere: false },
    );
    return null;
  }

  it("draws the device's film as its way back on its own Play page: ‹ up to its parent, poster and title the title's page, no × and no ▶ (P1–P3, D789)", async () => {
    playedHere();
    await place(titleServed(), "rail", { hasFilm: true, page: <PlayPageOfFile3 /> });
    await settleUntil(() => within().querySelector(".player-back--film") !== null);
    const wayBack = within().querySelector(".now-playing__film-row > .player-back--film");
    const back = wayBack?.querySelector(".player-back__back");
    expect(back?.getAttribute("href")).toBe("/");
    expect(back?.querySelector(".player-back__poster")).toBeNull();
    // The owner, 2026-12-22: a press on the poster and name went back, to Home, not to the film.
    const info = wayBack?.querySelector(".player-back__info");
    expect(info?.getAttribute("href")).toBe("/titles/10");
    expect(info?.querySelector(".player-back__poster")).not.toBeNull();
    expect(wordsOf(info ?? document.body, ".player-back__title")).toBe("Metropolis");
    expect(playOfIdle()).toBeNull();
    expect(buttonNamed(within(), "Close")).toBeUndefined();
  });

  // The owner, 2026-12-24: a server restart dropped the bar's film and the page's one way back.
  it("keeps its way back on the Play page, ‹, poster and title, as the server says the film cannot play and the bar drops it (D787 §12)", async () => {
    playedHere();
    await place(cannotPlay("diskMissing"), "rail", { hasFilm: true, page: <PlayPageOfFile3 /> });
    await settleUntil(() => readDeviceFilm() === undefined);
    await settleUntil(() => within().querySelector(".player-back--film") !== null);
    const wayBack = within().querySelector(".now-playing__film-row > .player-back--film");
    expect(wayBack?.querySelector(".player-back__back")?.getAttribute("href")).toBe("/");
    expect(wordsOf(wayBack ?? document.body, ".player-back__title")).toBe("Metropolis");
    expect(buttonNamed(within(), "Close")).toBeUndefined();
  });

  it("keeps ‹ on the Play page while the server cannot be reached for the title, and its poster and title come back with the next read that answers (D787 §12)", async () => {
    playedHere();
    const answered = titleServed()["GET /items/10"] as Answer;
    await place({ "GET /items/10": [refusal(503, "unavailable"), answered] }, "rail", {
      hasFilm: true,
      page: <PlayPageOfFile3 />,
    });
    await settleUntil(() => within().querySelector(".player-back") !== null);
    const back = within().querySelector(".now-playing__film-row > .player-back");
    expect(back?.getAttribute("href")).toBe("/");
    expect(within().querySelector(".player-back__title")).toBeNull();
    act(deviceFilmReported);
    await settleUntil(() => within().querySelector(".player-back__title") !== null);
    expect(wordsOf(within(), ".player-back__title")).toBe("Metropolis");
    expect(readDeviceFilm()?.fileId).toBe(3);
  });

  /** The film row's parts in order: "×" for the bar's ×, "film" for what plays. */
  const filmRowOrder = (): string[] =>
    [...(within().querySelector(".now-playing__film-row")?.children ?? [])].map((part) =>
      part.getAttribute("aria-label") === "Close" ? "×" : "film",
    );

  // P11: on a phone the ×, on the left, before the poster, as on a computer.
  it.each(["tabs", "rail"] as const)(
    "draws the ×, frame in %s, playing and idle, before the film (P11)",
    async (form) => {
      await casting({}, form);
      expect(filmRowOrder()).toEqual(["×", "film"]);
      mounted?.unmount();
      playedHere();
      await place(titleServed(), form, { hasFilm: true });
      await settleUntil(() => playOfIdle() !== null);
      expect(filmRowOrder()).toEqual(["×", "film"]);
    },
  );

  it("shows a cast's bar in its four parts: ×, the film, where and how far, opening its remote; ▶ alone for a film; the pill lit with the screen (D766 §1–§3)", async () => {
    await casting();
    expect(within().getAttribute("aria-label")).toBe("Now playing");
    expect(isIdle()).toBe(false);
    const left = opener() ?? document.body;
    expect(left.tagName).toBe("A");
    expect(left.getAttribute("aria-label")).toBe("Open the remote");
    expect(left.getAttribute("href")).toBe("/play/4");
    expect(wordsOf(left, ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(left, ".now-playing__state")).toMatch(/^1:01 \/ 10:00 · Ends /u);
    const transport = within().querySelector(".now-playing__transport") ?? document.body;
    expect(
      [...transport.querySelectorAll("[role=button]")].map((each) =>
        each.getAttribute("aria-label"),
      ),
    ).toEqual(["Play"]);
    expect(within().querySelector("input[type=range]")).toBeNull();
    expect(pillSays()).toBe("On Fire TV · Alone");
    expect(pill()?.classList.contains("session-chip--lit")).toBe(true);
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
  });

  it("draws a cast episode on the bar by its series' poster, never the mark of none (the owner, 2026-12-22)", async () => {
    await casting({
      "GET /items/2": [
        200,
        {
          id: 2,
          kind: "episode",
          name: "Metropolis",
          identificationState: "identified",
          art: { posterSha256: "cc20" },
          versions: [],
          extras: [],
          episode: {
            seriesId: 20,
            seriesName: "Its series",
            seasonNumber: 1,
            episodeNumber: 2,
          },
        },
      ],
    });
    await settleUntil(() => within().querySelector(".now-playing__thumb img") !== null);
    expect(within().querySelector(".now-playing__thumb img")?.getAttribute("src")).toContain(
      "/bytes/art/cc20/",
    );
  });

  it("turns idle as the cast ends, and plays again for the next", async () => {
    const { sockets } = await casting();
    await sockets.live.say({ type: "sending" });
    expect(isIdle()).toBe(true);
    expect(pillSays()).toBe("On This device · Alone");
    await sockets.live.say({ type: "sending", sending: { ...sending, castId: 10 } });
    await settleUntil(() => opener() !== null);
    expect(pillSays()).toBe("On Fire TV · Alone");
  });

  it("shows a ready receiver with nothing playing as the idle bar, its pill naming the screen", async () => {
    const { sockets } = await place();
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => pillSays() === "On Fire TV · Alone");
    expect(isIdle()).toBe(true);
    expect(within().querySelector("a")).toBeNull();
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(within().querySelector("progress")).toBeNull();
  });

  it("shows a hosted session's bar: its film by the group's name for it, the pill here and together; idle once it ends", async () => {
    await hosting({ roster: withAGuest });
    await settleUntil(() => opener()?.tagName === "A");
    const left = opener() ?? document.body;
    expect(left.getAttribute("aria-label")).toBe("Back to the video");
    expect(left.getAttribute("href")).toBe("/play/4");
    expect(wordsOf(left, ".now-playing__title")).toBe("Metropolis");
    expect(pillSays()).toBe("On This device · Together");
    expect(pill()?.classList.contains("session-chip--lit")).toBe(true);
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(isIdle()).toBe(true);
    expect(pillSays()).toBe("On This device · Alone");
  });

  // The revamp's final measurement (2026-12-20): hosting on the player, the player's transport and
  // the bar's were both on screen.
  it("draws its way back where × stands, no transport and no progress line, on the Play page of the film it plays (P1–P3, P5), and its film and transport elsewhere", async () => {
    const { services } = await hosting({ roster: withAGuest });
    await settleUntil(() => opener() !== null);
    act(() => {
      services.navigation.go({ screen: "play", fileId: 4, start: resumes });
    });
    await settleUntil(() => opener() === null);
    const wayBack = within().querySelector(".now-playing__film-row > .player-back--film");
    expect(wayBack?.tagName).toBe("A");
    expect(wordsOf(wayBack ?? document.body, ".player-back__title")).toBe("Metropolis");
    expect(closer()).toBeUndefined();
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(within().querySelector("progress")).toBeNull();
    expect(pillSays()).toBe("On This device · Together");
    act(() => {
      services.navigation.go({ screen: "play", fileId: 5, start: resumes });
    });
    await settleUntil(() => opener() !== null);
    expect(buttonNamed(within(), "Play")).toBeDefined();
    expect(closer()).toBeUndefined(); // the player's way out is its ‹ alone (the owner, 2026-12-31)
  });

  it("has the hosted session's details at hand as the bar shows, so its Invite shows them at once (the owner, 2026-10-12)", async () => {
    const { heard } = await hosting();
    expect(heard.map((each) => each.methodAndPath)).toContain("GET /together/7");
    expect(heldAnswer<{ sessionId: number }>(hostedDetailsKey(7))?.sessionId).toBe(7);
  });

  it("shows the cast and the session both while this tab casts the session it hosts: where it plays, and together, invited (D766 §3)", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    expect(pillSays()).toBe("On Fire TV · Together");
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
  });

  // The revamp's final measurement (2026-12-20): Watching with's heading was followed by the film's
  // name, and Stop casting showed twice, Playing on's and Watching with's.
  it("draws who watches under Watching with, not the film, and Stop casting once, This device's in Local devices, while this tab casts the session it hosts (R20, R21, R23, D875 §3)", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    const sheet = await opened(pill());
    await settleUntil(() => sheet.querySelector(".session-panel__person") !== null);
    expect(buttonWithText(sheet, "Stop casting")).toBeUndefined();
    expect([...sheet.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([
      "Local devices",
      "Watching with",
    ]);
    await localDevices.openDetails("This device");
    await settleUntil(() => localDevices.detailsButton("Stop casting") !== undefined);
    expect(localDevices.detailsButtons().filter((each) => each === "Stop casting")).toHaveLength(1);
  });

  it("sends the bar's Play to the receiver, over the cast's session", async () => {
    const { sockets } = await casting();
    const before = sockets.session.heard.length;
    await click(buttonNamed(within(), "Play"));
    expect(sockets.session.heard.slice(before)).toEqual([
      expect.objectContaining({ type: "command", command: "play" }),
    ]);
  });

  it("opens the session sheet by the pill, over the page, which stays: where it plays and Stop casting, which ends the cast and turns the bar idle, the sheet staying open (D752 §4)", async () => {
    const { services, sockets, heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    services.navigation.go({ screen: "home" });
    const dialog = await opened(pill());
    expect(dialog.querySelector("h2")?.textContent).toBe("Local devices");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    // Where it plays: This device's row, its details holding Stop casting; the receiver has no row
    // of its own (D875 §1, §3).
    await localDevices.pressInDetails("This device", "Stop casting");
    // Asked first (D822), the confirm in the sheet's place.
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    const question = document.querySelector<HTMLElement>('[role="alertdialog"]') ?? document.body;
    await click(buttonWithText(question, "Stop casting"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    await sockets.live.say({ type: "sending" });
    await settleUntil(() => localDevices.detailsButton("Stop casting") === undefined);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect(isIdle()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  it("opens the session sheet at its top by the idle bar's pill, with nothing playing and alone: the sheet, not straight onto the invite (D752 §4, D766 §3)", async () => {
    await place();
    const dialog = await opened(pill());
    expect(dialog.classList.contains("modal-dialog--sheet")).toBe(true);
    expect(dialog.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(dialog.querySelector("h2")?.textContent).toBe("Local devices");
    expect(isSessionPanelOpen()).toBe(true);
  });

  it("draws the invite inside the session sheet, in Watching with's place, the sheet staying open, and Cancel brings Watching with back (D752 §4)", async () => {
    await place();
    const dialog = await opened(pill());
    await click(buttonWithText(dialog, "Invite someone"));
    const invite = (): Element | null => dialog.querySelector(".watch-together__invite");
    await settleUntil(() => invite() !== null);
    expect(invite()?.querySelector("h3")?.textContent).toBe("Invite someone to watch with you");
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector("h2")?.textContent).toBe("Local devices");
    await click(buttonWithText(dialog, "Cancel"));
    expect(invite()).toBeNull();
    expect(dialog.open).toBe(true);
    expect(buttonWithText(dialog, "Invite someone")).toBeDefined();
  });

  it("moves the page to the remote by the film row", async () => {
    const { services } = await casting();
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("opens the host's session sheet by the pill: Invite, drawn inside it, which stays open, and no Leave", async () => {
    await hosting({ roster: withAGuest });
    await settleUntil(() => pillSays() === "On This device · Together");
    const panel = await opened(pill());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(buttonWithText(panel, "Leave")).toBeUndefined();
    await click(buttonWithText(panel, "Invite someone"));
    const invite = (): Element | null => panel.querySelector(".watch-together__invite > h3");
    await settleUntil(() => invite() !== null);
    expect(invite()?.textContent).toBe("Invite someone to watch with you");
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(panel.open).toBe(true);
  });

  /** Ends the hosted session from the sheet the pill opens, the server answering with answer. */
  async function endFromThePanel(
    answer: Answers[string],
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({ "DELETE /together/7": answer });
    placed.services.navigation.go({ screen: "browse", library: 1 });
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7 });
    await opened(pill());
    await settleUntil(
      () => buttonWithText(document.body, "End session for everyone") !== undefined,
    );
    await click(buttonWithText(document.body, "End session for everyone"));
    await click(buttonWithText(document.body, "End it"));
    await settleUntil(() =>
      placed.heard.some((each) => each.methodAndPath === "DELETE /together/7"),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return placed;
  }

  // The owner, 2026-10-30: the session ended from its dialog, Watch Together's dialog showed again; and
  // the host's film played on alone (D389 §1). The page stays where it was (R25, amending D389 §1).
  it("closes the session's dialog as the session is ended from it, nothing opening it again, the bar idle, the page staying with no word (D385's Also, R25)", async () => {
    const { services } = await endFromThePanel([204, undefined]);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    expect(isIdle()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(currentNotice()).toBeUndefined();
  });

  // Principles §28: the answer to an end that ended it lost, the second try is answered 404; it showed
  // a problem and said the session ended elsewhere.
  it("takes a session the server no longer has as ended, as its end is tried again, the page staying with no word (R25)", async () => {
    const { services } = await endFromThePanel(refusal(404, "notFound"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(currentNotice()).toBeUndefined();
  });

  it("draws a session with nothing playing as the idle bar, its pill opening the session's sheet", async () => {
    await hosting({ roster: withAGuest, group: nothingPlays });
    await settleUntil(() => pillSays() === "On This device · Together");
    expect(isIdle()).toBe(true);
    expect(within().querySelector(".now-playing__transport")).toBeNull();
    const panel = await opened(pill());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
  });

  it("draws a phone's bar as its film row, one press to the remote, over the transport, play and no steps, and the pill (D766 §1)", async () => {
    const { services } = await casting({}, "tabs");
    expect(within().classList.contains("now-playing--phone")).toBe(true);
    const filmRow = within().querySelector(".now-playing__film-row") ?? document.body;
    const controlRow = within().querySelector(".now-playing__control-row") ?? document.body;
    expect(filmRow.nextElementSibling).toBe(controlRow);
    expect(filmRow.contains(opener())).toBe(true);
    expect(controlRow.contains(buttonNamed(within(), "Play") ?? null)).toBe(true);
    expect(controlRow.contains(pill())).toBe(true);
    expect(within().querySelector(".now-playing__state")?.textContent).toMatch(
      /^1:01 \/ 10:00 · Ends /u,
    );
    expect(within().querySelector("input[type=range]")).toBeNull();
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
    expect(buttonNamed(within(), "Play")).toBeDefined();
    expect(buttonNamed(within(), "Back 10 s")).toBeUndefined();
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("draws a television's bar as the computer's: ×, what plays one press to the remote, the transport and the pill, each in the page's arrows (D777 §1, §2)", async () => {
    const { services } = await casting({}, "television");
    expect(within().classList.contains("now-playing--television")).toBe(true);
    expect(isIdle()).toBe(false);
    expect(buttonNamed(within(), "Close")).toBeDefined();
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(within(), ".now-playing__state")).toMatch(/^1:01 \/ 10:00 · Ends /u);
    const transport = within().querySelector(".now-playing__transport");
    expect(transport?.contains(buttonNamed(within(), "Play") ?? null)).toBe(true);
    // Every control on it is the page's arrows' to reach, none held out.
    const controls = [...within().querySelectorAll<HTMLElement>("a, button, [role=button]")];
    expect(controls.length).toBeGreaterThan(2);
    expect(controls.filter((control) => control.tabIndex < 0)).toEqual([]);
    expect(pillSays()).toBe("On Fire TV · Alone");
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("shows the device's film on a television's idle bar, with ▶, its pill in the page's arrows (D777 §2)", async () => {
    playedHere();
    const { sockets } = await place(titleServed(), "television", { hasFilm: true });
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => playOfIdle() !== null && pillSays() === "On Fire TV · Alone");
    expect(within().classList.contains("now-playing--television")).toBe(true);
    expect(within().classList.contains("now-playing--lastPlayed")).toBe(true);
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
    expect(playOfIdle()?.getAttribute("href")).toContain("/play/3");
    expect(pill()?.tabIndex).toBe(0);
  });

  it("keeps a computer's pill in the page's arrows, as Down from the page's last control reaches it", async () => {
    await place();
    expect(pill()?.tabIndex).toBe(0);
  });

  it("opens the session sheet from a phone's pill, of a session that plays", async () => {
    await hosting({ roster: withAGuest, group: welcome.group, form: "tabs" });
    await settleUntil(() => opener() !== null);
    expect(within().classList.contains("now-playing--phone")).toBe(true);
    const panel = await opened(pill());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(isSessionPanelOpen()).toBe(true);
  });

  it("closes a panel left open once nothing it shows is on", async () => {
    await hosting();
    act(() => {
      openSessionPanel();
    });
    await settleUntil(() => document.querySelector("dialog[open]") !== null);
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(isSessionPanelOpen()).toBe(false);
    await settleUntil(() => document.querySelector("dialog[open]") === null);
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  /** The bar's ×. */
  const closer = (): HTMLElement | undefined => buttonNamed(within(), "Close");

  const ended: Answers = { "DELETE /together/7": [204, undefined] };

  it("empties the idle bar by its ×: the device's film out of it, asking the server nothing, the pill alone after (D787 §3)", async () => {
    playedHere();
    const { heard } = await place(titleServed(), "rail", { hasFilm: true });
    await settleUntil(() => playOfIdle() !== null);
    await click(closer());
    await settleUntil(() => playOfIdle() === null);
    expect(readDeviceFilm()).toBeUndefined();
    expect(heard.some((request) => request.methodAndPath.startsWith("POST"))).toBe(false);
    expect(within().querySelector(".now-playing__title")).toBeNull();
    expect(pillSays()).toBe("On This device · Alone");
  });

  it("stops a cast alone by the ×, asked first, its receiver too, and takes its film out of the device's bar (D766 §B11, D787 §3, D822)", async () => {
    putDeviceFilm({ fileId: 4, itemId: 2 });
    const { heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    await click(closer());
    const question = (): HTMLElement | null => document.querySelector('[role="alertdialog"]');
    await settleUntil(() => question() !== null);
    expect(question()?.textContent).toContain("Stop casting?");
    expect(question()?.textContent).toContain("The film stops playing on Fire TV");
    expect(document.activeElement?.textContent).toBe("Keep casting");
    await click(buttonWithText(question() ?? document.body, "Keep casting"));
    await settleUntil(() => question() === null);
    expect(asked(heard, "POST /me/casts/9/end")).toBe(false);
    await click(closer());
    await settleUntil(() => question() !== null);
    await click(buttonWithText(question() ?? document.body, "Stop casting"));
    await settleUntil(() => asked(heard, "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    expect(readDeviceFilm()).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it('asks a host with anyone else in the session first, "Stop for everyone?", naming them, and ends it only by saying so (D766 §B12)', async () => {
    const { heard } = await hosting({ roster: withAGuest, answers: ended });
    await settleUntil(() => opener() !== null);
    await click(closer());
    await settleUntil(() => document.querySelector("dialog[open]") !== null);
    const question = document.querySelector<HTMLDialogElement>("dialog[open]") ?? document.body;
    expect(question.textContent).toContain("Stop for everyone?");
    expect(question.textContent).toContain("Ada is watching with you.");
    await click(buttonWithText(question, "Keep watching"));
    await settleUntil(() => document.querySelector("dialog[open]") === null);
    expect(asked(heard, "DELETE /together/7")).toBe(false);
    await click(closer());
    await settleUntil(() => document.querySelector("dialog[open]") !== null);
    await click(buttonWithText(document.body, "Stop for everyone"));
    await settleUntil(() => asked(heard, "DELETE /together/7"));
    await settleUntil(() => isIdle());
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
  });

  it("ends a session the host is alone in by the ×, asking nothing (D766 §B12)", async () => {
    const { heard } = await hosting({ answers: ended });
    await settleUntil(() => opener() !== null);
    await click(closer());
    await settleUntil(() => asked(heard, "DELETE /together/7"));
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});
