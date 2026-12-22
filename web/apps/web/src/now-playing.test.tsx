// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { deviceFilmKey, putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { LiveProvider } from "./live.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { currentNotice } from "./notice.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { resumes } from "./router.ts";
import { useWayBackForTheBar } from "./play-way-back.ts";
import { forgetTheSession } from "./session-forgetting.ts";
import { isSessionPanelOpen, openSessionPanel } from "./session-panel-open.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { cast, filmReads, sending, welcome } from "./test-castee.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { heldAnswer } from "./use-resource.ts";

/** The session this tab hosts, as GET /together/7 has it: film 4 on, by its name. */
const hostedSession = {
  sessionId: 7,
  links: [],
  members: [{ id: 2, name: "owner", isHost: true, devices: [] }],
  fileId: 4,
  titleName: "Metropolis",
  durationMs: 600_000,
};

/** The session's roster with a guest in it, beside its host. */
const withAGuest = [
  { id: 2, name: "owner", isHost: true, devices: [] },
  { id: 3, name: "Ada", isHost: false, devices: [] },
] as const;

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
  ): Promise<{
    readonly services: ReturnType<typeof servedBy>;
    readonly sockets: ReturnType<typeof liveAndSession>;
    readonly heard: Heard[];
  }> {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me/casts": [200, { casts: [cast] }],
        "GET /me/devices": [200, { devices: [] }],
        "GET /together/7": [200, hostedSession],
        "GET /files/4/up-next": [200, {}],
        ...filmReads,
        ...answers,
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastsKeptOnEveryPage />
          <NowPlayingPlace form={form} hasFilm={hasFilm} />
          {page}
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
    return { services, sockets, heard };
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

  /** What the session's group plays: film 4, named by the group for every member (D762). */
  const namedFilm = { ...welcome.group, filmName: "Metropolis", durationMs: 600_000 };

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
    ["can no longer play", titleServed({ unavailable: { nodeName: "nas", reason: "nodeAway" } })],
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

  it("shows no film where this device played none, whatever the server played last elsewhere (D787 §1)", async () => {
    const { heard } = await place(titleServed(), "rail", { hasFilm: true });
    expect(playOfIdle()).toBeNull();
    expect(heard.some((request) => request.methodAndPath === "GET /home")).toBe(false);
  });

  it("shows another tab's film as it starts it, by the storage event (D787 §2)", async () => {
    await place(titleServed(), "rail", { hasFilm: true });
    expect(playOfIdle()).toBeNull();
    window.localStorage.setItem(deviceFilmKey, JSON.stringify({ fileId: 3, itemId: 10 }));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: deviceFilmKey }));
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

  /** The Play page of file 3, its parent the film's page, as PlayerView hands the bar its way back. */
  function PlayPageOfFile3(): null {
    const to = { screen: "title", itemId: 10 } as const;
    const crumbs = [{ label: "Metropolis", to, isIt: () => false }];
    useWayBackForTheBar(3, { crumbs, here: "Metropolis" }, undefined);
    return null;
  }

  it("draws the device's film as its way back on its own Play page: ‹, poster and title one press up to its parent, no × and no ▶ (P1–P3)", async () => {
    playedHere();
    await place(titleServed(), "rail", { hasFilm: true, page: <PlayPageOfFile3 /> });
    await settleUntil(() => within().querySelector(".player-back--film") !== null);
    const wayBack = within().querySelector(".now-playing__film-row > .player-back--film");
    expect(wayBack?.getAttribute("href")).toBe("/titles/10");
    expect(wordsOf(wayBack ?? document.body, ".player-back__title")).toBe("Metropolis");
    expect(playOfIdle()).toBeNull();
    expect(buttonNamed(within(), "Close")).toBeUndefined();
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
  it("draws who watches under Watching with, not the film, and Stop casting once, Playing on's, while this tab casts the session it hosts (R20, R21, R23)", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    const sheet = await opened(pill());
    await settleUntil(() => sheet.querySelector(".session-panel__person") !== null);
    const stops = [...sheet.querySelectorAll("button")].filter(
      (button) => button.textContent === "Stop casting",
    );
    expect(stops).toHaveLength(1);
    expect(
      sheet.querySelector(".session-sheet__section:first-of-type")?.contains(stops[0] ?? null),
    ).toBe(true);
    expect([...sheet.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([
      "Playing on",
      "Watching with",
    ]);
  });

  it("opens the session sheet by a guest's pill, on a role that may not host: Leave, and no Invite", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const { sockets } = await place();
    await sockets.session.accept();
    const guestsWelcome = {
      ...welcome,
      sessionId: 8,
      memberId: 3,
      isHost: false,
      roster: withAGuest,
    };
    await sockets.session.say(guestsWelcome);
    await settleUntil(() => opener() !== null);
    // A group that names no film, as a server's that cannot read it.
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("A film");
    expect(pillSays()).toBe("On This device · Together");
    const panel = await opened(pill());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
    // The panel's own hold on the session, welcomed as the bar's was.
    await sockets.session.accept();
    await sockets.session.say(guestsWelcome);
    expect(buttonWithText(panel, "Invite someone")).toBeUndefined();
    expect(buttonWithText(panel, "Leave")).toBeDefined();
    expect(isSessionPanelOpen()).toBe(true);
  });

  // The revamp's final measurement (2026-12-20): a guest by link, who reads no title, saw "A film"
  // and no poster.
  it("names a guest's film and shows its poster as the group names them, reading no title (D762)", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const poster = "a1".repeat(32);
    const { sockets, heard } = await place();
    await sockets.session.accept();
    await sockets.session.say({
      ...welcome,
      sessionId: 8,
      memberId: 3,
      isHost: false,
      roster: withAGuest,
      group: { ...namedFilm, itemId: 2, posterSha256: poster },
    });
    await settleUntil(() => opener() !== null);
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
    expect(within().querySelector("img")?.getAttribute("src")).toContain(poster);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /items/2");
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
    expect(dialog.querySelector("h2")?.textContent).toBe("Playing on");
    expect(dialog.textContent).toContain("Playing on Fire TV");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    await click(buttonWithText(dialog, "Stop casting"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    await sockets.live.say({ type: "sending" });
    await settleUntil(() => buttonWithText(dialog, "Stop casting") === undefined);
    expect(dialog.open).toBe(true);
    expect(isIdle()).toBe(true);
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  it("opens the session sheet at its top by the idle bar's pill, with nothing playing and alone: the sheet, not straight onto the invite (D752 §4, D766 §3)", async () => {
    await place();
    const dialog = await opened(pill());
    expect(dialog.classList.contains("modal-dialog--sheet")).toBe(true);
    expect(dialog.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(dialog.querySelector("h2")?.textContent).toBe("Playing on");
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
    expect(dialog.querySelector("h2")?.textContent).toBe("Playing on");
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

  /** Whether heard holds a request of methodAndPath. */
  const asked = (heard: readonly Heard[], methodAndPath: string): boolean =>
    heard.some((each) => each.methodAndPath === methodAndPath);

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

  it("stops a cast alone by the ×, its receiver too, and takes its film out of the device's bar, asking nothing (D766 §B11, D787 §3)", async () => {
    putDeviceFilm({ fileId: 4, itemId: 2 });
    const { heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    await click(closer());
    await settleUntil(() => asked(heard, "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    expect(readDeviceFilm()).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("leaves a guest's session by the ×, the others watching on, the session not ended (D766 §B11)", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const { sockets, heard } = await place({ "POST /together/leave": [204, null] });
    await sockets.session.accept();
    await sockets.session.say({
      ...welcome,
      sessionId: 8,
      memberId: 3,
      isHost: false,
      roster: withAGuest,
    });
    await settleUntil(() => opener() !== null);
    await click(closer());
    await settleUntil(() => asked(heard, "POST /together/leave"));
    expect(asked(heard, "DELETE /together/8")).toBe(false);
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
