// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { LiveProvider } from "./live.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { currentNotice } from "./notice.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { resumes } from "./router.ts";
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
import { handAnswer, heldAnswer } from "./use-resource.ts";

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

describe("the bar of what plays, idle or playing, its film row and its chips (D722 §6, D752)", () => {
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
    form: Exclude<NavigationForm, "television"> = "rail",
    { page = null, hasLastPlayed = false }: { page?: ReactNode; hasLastPlayed?: boolean } = {},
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
          <NowPlayingPlace form={form} hasLastPlayed={hasLastPlayed} />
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

  /** The output chip, where the film plays (D752 §3). */
  const outputChip = (): HTMLElement | null =>
    within().querySelector<HTMLElement>('.session-chip[aria-label^="Playing on: "]');

  /** The company chip, who this person watches with (D752 §3). */
  const companyChip = (): HTMLElement | null =>
    within().querySelector<HTMLElement>('.session-chip[aria-label^="Watching with: "]');

  const isIdle = (): boolean => within().classList.contains("now-playing--idle");

  /** The bar once its code has loaded, a cast on: the live connection saying it, its session welcomed. */
  async function casting(
    answers: Answers = {},
    form: Exclude<NavigationForm, "television"> = "rail",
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
  async function hosting(
    roster: typeof welcome.roster | typeof withAGuest = welcome.roster,
    group: Partial<typeof namedFilm> & typeof welcome.group = namedFilm,
    form: Exclude<NavigationForm, "television"> = "rail",
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({}, form);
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

  it("shows the idle bar, its chips alone, and opens no session, while nothing plays: no cast, a cast no receiver has taken, no session", async () => {
    const { sockets } = await place();
    expect(isIdle()).toBe(true);
    expect(within().getAttribute("aria-label")).toBe("Now playing");
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: This device");
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: Alone");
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
   * Home's answer, as the tab holds it once a page has read Home: one film part watched, in Continue
   * Watching, and another, finished, played last (D763).
   */
  async function homeHeld(last: { readonly unavailable?: object } = {}): Promise<void> {
    await act(async () => {
      handAnswer("home", {
        continueWatching: [
          { id: 11, kind: "movie", name: "Nosferatu", fileId: 5, positionMs: 1, durationMs: 2 },
        ],
        lastPlayed: {
          id: 10,
          kind: "movie",
          name: "Metropolis",
          fileId: 3,
          positionMs: 500_000,
          durationMs: 1_000_000,
          ...last,
        },
      });
      await Promise.resolve();
    });
  }
  const playOfIdle = (): HTMLElement | null =>
    within().querySelector<HTMLElement>(".now-playing__play");

  it("shows the last thing played on the idle bar once Home is held, with its place and Play, which says the screen picked with nothing on it (R31)", async () => {
    const { sockets } = await place({}, "rail", { hasLastPlayed: true });
    expect(playOfIdle()).toBeNull();
    await homeHeld();
    await settleUntil(() => playOfIdle() !== null);
    expect(wordsOf(within(), ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(within(), ".now-playing__state")).toContain("8:20");
    expect(playOfIdle()?.textContent).toBe("Play");
    expect(playOfIdle()?.getAttribute("href")).toContain("/play/3");
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => playOfIdle()?.textContent === "Play on Fire TV");
    expect(isIdle()).toBe(true);
  });

  it("shows nothing on the idle bar where the last thing played cannot be read now, not Continue Watching's first", async () => {
    await place({}, "rail", { hasLastPlayed: true });
    await homeHeld({ unavailable: { nodeName: "nas", reason: "nodeAway" } });
    await settleUntil(() => heldAnswer("home") !== undefined);
    expect(playOfIdle()).toBeNull();
    expect(within().querySelector(".now-playing__title")).toBeNull();
  });

  it("says Play for everyone on the idle bar's last thing played while this tab hosts a session that plays nothing", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place({}, "rail", { hasLastPlayed: true });
    await sockets.session.accept();
    await sockets.session.say({ ...welcome, sessionId: 7, group: nothingPlays });
    await homeHeld();
    await settleUntil(() => playOfIdle()?.textContent === "Play for everyone");
  });

  it("shows a cast's bar in three zones: the film, where and how far, opening its remote; back 10, play and forward 10; the output chip lit with the screen", async () => {
    await casting();
    expect(within().getAttribute("aria-label")).toBe("Now playing");
    expect(isIdle()).toBe(false);
    const left = opener() ?? document.body;
    expect(left.tagName).toBe("A");
    expect(left.getAttribute("aria-label")).toBe("Open the remote");
    expect(left.getAttribute("href")).toBe("/play/4");
    expect(wordsOf(left, ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(left, ".now-playing__state")).toBe("On Fire TV · 1:01 / 10:00");
    const middle = within().querySelector(".now-playing__middle") ?? document.body;
    expect(
      [...middle.querySelectorAll("[role=button]")].map((each) => each.getAttribute("aria-label")),
    ).toEqual(["Back 10 s", "Play", "Forward 10 s"]);
    expect(within().querySelector("input[type=range]")).toBeNull();
    const output = outputChip() ?? document.body;
    expect(output.getAttribute("aria-label")).toBe("Playing on: Fire TV");
    expect(output.classList.contains("session-chip--lit")).toBe(true);
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: Alone");
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
  });

  it("turns idle as the cast ends, and plays again for the next", async () => {
    const { sockets } = await casting();
    await sockets.live.say({ type: "sending" });
    expect(isIdle()).toBe(true);
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: This device");
    await sockets.live.say({ type: "sending", sending: { ...sending, castId: 10 } });
    await settleUntil(() => opener() !== null);
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: Fire TV");
  });

  it("shows a ready receiver with nothing playing as the idle bar, its output chip naming the screen", async () => {
    const { sockets } = await place();
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => outputChip()?.getAttribute("aria-label") === "Playing on: Fire TV");
    expect(isIdle()).toBe(true);
    expect(within().querySelector("a")).toBeNull();
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(within().querySelector("progress")).toBeNull();
  });

  it("shows a hosted session's bar: its film by the group's name for it, with whom, the company chip with the others, the output chip here; idle once it ends", async () => {
    await hosting(withAGuest);
    await settleUntil(() => opener()?.tagName === "A");
    const left = opener() ?? document.body;
    expect(left.getAttribute("aria-label")).toBe("Back to the video");
    expect(left.getAttribute("href")).toBe("/play/4");
    expect(wordsOf(left, ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(left, ".now-playing__state")).toMatch(/^With Ada · /u);
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: With 1");
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: This device");
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(isIdle()).toBe(true);
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: Alone");
  });

  // The revamp's final measurement (2026-12-20): hosting on the player, the player's transport and
  // the bar's were both on screen.
  it("draws its chip row alone on the Play page of the film it plays, whose player's controls are the bar expanded (R40), and its film row and transport elsewhere", async () => {
    const { services } = await hosting(withAGuest);
    await settleUntil(() => opener() !== null);
    act(() => {
      services.navigation.go({ screen: "play", fileId: 4, start: resumes });
    });
    await settleUntil(() => opener() === null);
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(within().querySelector("progress")).toBeNull();
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: With 1");
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: This device");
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

  it("shows the cast and the session both while this tab casts the session it hosts: where it plays, both chips", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    expect(outputChip()?.getAttribute("aria-label")).toBe("Playing on: Fire TV");
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: Invited · waiting");
    expect(within().querySelector(".now-playing__state")?.textContent).toMatch(/^On Fire TV/u);
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
  });

  // The revamp's final measurement (2026-12-20): Watching with's heading was followed by the film's
  // name, and Stop casting showed twice, Playing on's and Watching with's.
  it("draws who watches under Watching with, not the film, and Stop casting once, Playing on's, while this tab casts the session it hosts (R20, R21, R23)", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => opener() !== null);
    const sheet = await opened(companyChip());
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

  it("opens Watch Together's dialog by a guest's company chip, naming the host, on a role that may not host: Leave, and no Invite", async () => {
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
    expect(companyChip()?.getAttribute("aria-label")).toBe("Watching with: With owner");
    const panel = await opened(companyChip());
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

  it("opens the session sheet by the output chip, over the page, which stays: where it plays and Stop casting, which ends the cast and turns the bar idle, the sheet staying open (D752 §4)", async () => {
    const { services, sockets, heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    services.navigation.go({ screen: "home" });
    const dialog = await opened(outputChip());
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

  it("opens the session sheet by the idle bar's output chip, with nothing playing", async () => {
    await place();
    const dialog = await opened(outputChip());
    expect(dialog.classList.contains("modal-dialog--sheet")).toBe(true);
    expect(dialog.querySelector("h2")?.textContent).toBe("Playing on");
  });

  it("opens the session sheet by the idle bar's company chip, alone: the sheet, not straight onto the invite (D752 §4)", async () => {
    await place();
    const dialog = await opened(companyChip());
    expect(dialog.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(isSessionPanelOpen()).toBe(true);
  });

  it("draws the invite inside the session sheet, in Watching with's place, the sheet staying open, and Cancel brings Watching with back (D752 §4)", async () => {
    await place();
    const dialog = await opened(companyChip());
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

  it("opens the host's Watch Together dialog by the company chip: Invite, drawn inside it, which stays open, and no Leave", async () => {
    await hosting(withAGuest);
    await settleUntil(() => companyChip()?.getAttribute("aria-label") === "Watching with: With 1");
    const panel = await opened(companyChip());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
    expect(buttonWithText(panel, "Leave")).toBeUndefined();
    await click(buttonWithText(panel, "Invite someone"));
    const invite = (): Element | null => panel.querySelector(".watch-together__invite > h3");
    await settleUntil(() => invite() !== null);
    expect(invite()?.textContent).toBe("Invite someone to watch with you");
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(panel.open).toBe(true);
  });

  /** Ends the hosted session from the dialog the company chip opens, the server answering with answer. */
  async function endFromThePanel(
    answer: Answers[string],
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({ "DELETE /together/7": answer });
    placed.services.navigation.go({ screen: "browse", library: 1 });
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7 });
    await opened(companyChip());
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

  it("draws a session with nothing playing as the idle bar, its company chip opening the session's dialog", async () => {
    await hosting(withAGuest, nothingPlays);
    await settleUntil(() => companyChip()?.getAttribute("aria-label") === "Watching with: With 1");
    expect(isIdle()).toBe(true);
    expect(within().querySelector(".now-playing__middle")).toBeNull();
    const panel = await opened(companyChip());
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
  });

  it("draws a phone's bar as its film row, one press to the remote with play and no steps, over its chip row", async () => {
    const { services } = await casting({}, "tabs");
    expect(within().classList.contains("now-playing--phone")).toBe(true);
    const filmRow = within().querySelector(".now-playing__film-row") ?? document.body;
    const chipRow = within().querySelector(".now-playing__chip-row") ?? document.body;
    expect(filmRow.nextElementSibling).toBe(chipRow);
    expect(filmRow.contains(opener())).toBe(true);
    expect(chipRow.contains(outputChip())).toBe(true);
    expect(chipRow.contains(companyChip())).toBe(true);
    expect(within().querySelector(".now-playing__state")?.textContent).toBe(
      "On Fire TV · 1:01 / 10:00",
    );
    expect(within().querySelector("input[type=range]")).toBeNull();
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
    expect(buttonNamed(within(), "Play")).toBeDefined();
    expect(buttonNamed(within(), "Back 10 s")).toBeUndefined();
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("opens Watch Together's dialog from a phone's company chip, of a session that plays", async () => {
    await hosting(withAGuest, welcome.group, "tabs");
    await settleUntil(() => opener() !== null);
    expect(within().classList.contains("now-playing--phone")).toBe(true);
    const panel = await opened(companyChip());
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
});
