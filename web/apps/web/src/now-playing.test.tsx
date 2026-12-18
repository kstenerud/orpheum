// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { LiveProvider } from "./live.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { currentNotice } from "./notice.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { PlayButton } from "./play-button.tsx";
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
import { heldAnswer } from "./use-resource.ts";

/** The session this tab hosts, as GET /together/7 has it: film 4 on, by its name. */
const hostedSession = {
  sessionId: 7,
  nextRights: { canPlayPause: true, canSeek: true },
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

describe("the bar of what plays elsewhere, its three zones and the phone's card (D722 §6, D740's slice 7)", () => {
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
    page: ReactNode = null,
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
          <NowPlayingPlace form={form} />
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

  /** The left zone's press: to the player, the remote, or the session's panel. */
  const opener = (): HTMLElement | null => within().querySelector(".now-playing__open");
  /** The words of the first element in container that selector matches, if any. */
  const wordsOf = (container: Element, selector: string): string | null | undefined =>
    container.querySelector(selector)?.textContent;

  const castButton = (): HTMLElement | null =>
    within().querySelector(".now-playing__cast [role=button]");

  const sessionButton = (): HTMLElement | null => within().querySelector(".now-playing__session");

  const mainButton = (): HTMLElement | null => within().querySelector(".now-playing__main");

  /** The bar once its code has loaded, a cast on: the live connection saying it, its session welcomed. */
  async function casting(
    answers: Answers = {},
    form: Exclude<NavigationForm, "television"> = "rail",
    page: ReactNode = null,
  ): Promise<Awaited<ReturnType<typeof place>>> {
    const placed = await place(answers, form, page);
    await placed.sockets.live.say({ type: "sending", sending });
    await settleUntil(() => bar() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say(welcome);
    return placed;
  }

  /** The bar once its code has loaded, this tab hosting session 7, its panel welcomed with roster. */
  async function hosting(
    roster: typeof welcome.roster | typeof withAGuest = welcome.roster,
    group: typeof welcome.group = welcome.group,
    form: Exclude<NavigationForm, "television"> = "rail",
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({}, form);
    await settleUntil(() => bar() !== null);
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

  it("shows no bar, and asks for none of its code, while nothing plays elsewhere: no cast, a cast no receiver has taken, no session", async () => {
    const { sockets } = await place();
    expect(bar()).toBeNull();
    await sockets.live.say({ type: "sending" });
    expect(bar()).toBeNull();
    // Asked of a device that has not said Use yet: its asking is the Cast menu's, no bar's.
    await sockets.live.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(bar()).toBeNull();
    expect(sockets.session.openedCount()).toBe(0);
  });

  it("shows a cast's bar in three zones: the film, where and how far, opening its remote; back 10, play and forward 10; the cast's button lit and the way to the remote", async () => {
    await casting();
    expect(within().getAttribute("aria-label")).toBe("Now playing");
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
    const cast = castButton() ?? document.body;
    expect(cast.getAttribute("aria-label")).toBe("Playing on Fire TV");
    expect(cast.classList.contains("icon-button--running")).toBe(true);
    const main = mainButton() ?? document.body;
    expect(main.textContent).toBe("Remote");
    expect(main.getAttribute("href")).toBe("/play/4");
    expect(sessionButton()).toBeNull();
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
  });

  it("goes as the cast ends, and comes back for the next", async () => {
    const { sockets } = await casting();
    await sockets.live.say({ type: "sending" });
    expect(bar()).toBeNull();
    await sockets.live.say({ type: "sending", sending: { ...sending, castId: 10 } });
    await settleUntil(() => bar() !== null);
    expect(castButton()?.getAttribute("aria-label")).toBe("Playing on Fire TV");
  });

  it("shows a ready receiver's bar with nothing playing: no way to a player, no transport, no main button", async () => {
    const { sockets } = await place();
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => bar() !== null);
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("Nothing playing");
    expect(within().querySelector(".now-playing__state")?.textContent).toBe("On Fire TV");
    expect(within().querySelector("a")).toBeNull();
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(within().querySelector("progress")).toBeNull();
    expect(castButton()?.getAttribute("aria-label")).toBe("Playing on Fire TV");
  });

  it("shows a hosted session's bar: its film by the session's name for it, with whom, the others' chips, an unlit cast button and Session", async () => {
    await hosting(withAGuest);
    await settleUntil(() => opener()?.tagName === "A");
    const left = opener() ?? document.body;
    expect(left.getAttribute("aria-label")).toBe("Back to the video");
    expect(left.getAttribute("href")).toBe("/play/4");
    expect(wordsOf(left, ".now-playing__title")).toBe("Metropolis");
    expect(wordsOf(left, ".now-playing__state")).toMatch(/^With Ada · /u);
    const people = within().querySelector(".now-playing__people");
    expect(people?.getAttribute("aria-label")).toBe("In the session: Ada");
    expect(people?.querySelectorAll(".person-chip")).toHaveLength(1);
    expect(castButton()?.getAttribute("aria-label")).toBe("Play on another device");
    expect(castButton()?.classList.contains("icon-button--running")).toBe(false);
    expect(mainButton()?.textContent).toBe("Back to video");
    expect(sessionButton()?.textContent).toBe("Session ▴");
    // Gone with the session.
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(bar()).toBeNull();
  });

  it("has the hosted session's details at hand as the bar shows, so its Invite shows them at once (the owner, 2026-10-12)", async () => {
    const { heard } = await hosting();
    expect(heard.map((each) => each.methodAndPath)).toContain("GET /together/7");
    expect(heldAnswer<{ sessionId: number }>(hostedDetailsKey(7))?.sessionId).toBe(7);
  });

  it("shows the cast and the session both while this tab casts the session it hosts: where it plays, the lit cast button and Session", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => sessionButton() !== null);
    expect(castButton()?.getAttribute("aria-label")).toBe("Playing on Fire TV");
    expect(within().querySelector(".now-playing__state")?.textContent).toMatch(/^On Fire TV/u);
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
  });

  it("opens a guest's session panel by Session, on a role that may not host: Leave, and no Invite", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const { sockets } = await place();
    await settleUntil(() => bar() !== null);
    await sockets.session.accept();
    const guestsWelcome = {
      ...welcome,
      sessionId: 8,
      memberId: 3,
      isHost: false,
      roster: withAGuest,
    };
    await sockets.session.say(guestsWelcome);
    expect(within().querySelector(".now-playing__title")?.textContent).toBe("A film");
    expect(within().querySelector(".now-playing__people")?.getAttribute("aria-label")).toBe(
      "In the session: owner",
    );
    const panel = await opened(sessionButton());
    expect(panel.querySelector("h2")?.textContent).toBe("Watch Together");
    // The panel's own hold on the session, welcomed as the bar's was.
    await sockets.session.accept();
    await sockets.session.say(guestsWelcome);
    expect(buttonWithText(panel, "Invite someone")).toBeUndefined();
    expect(buttonWithText(panel, "Leave")).toBeDefined();
    expect(isSessionPanelOpen()).toBe(true);
  });

  it("sends the bar's Play to the receiver, over the cast's session", async () => {
    const { sockets } = await casting();
    const before = sockets.session.heard.length;
    await click(buttonNamed(within(), "Play"));
    expect(sockets.session.heard.slice(before)).toEqual([
      expect.objectContaining({ type: "command", command: "play" }),
    ]);
  });

  it("opens Cast by the lit cast button, over the page, which stays: where it plays and Stop casting, which ends the cast and the bar", async () => {
    const { services, sockets, heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    services.navigation.go({ screen: "home" });
    const dialog = await opened(castButton());
    expect(dialog.querySelector("h2")?.textContent).toBe("Cast");
    expect(dialog.textContent).toContain("Playing on Fire TV");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    await click(buttonWithText(dialog, "Stop casting"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    await sockets.live.say({ type: "sending" });
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(bar()).toBeNull();
  });

  it("moves the page to the remote by the left zone and by the main button", async () => {
    const { services } = await casting();
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
    services.navigation.go({ screen: "home" });
    await click(mainButton() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("draws no main button of its own where the page has its own Play, and draws it again as the page's goes", async () => {
    let putAway: (() => void) | undefined;
    function Page(): ReactNode {
      const [isShown, setIsShown] = useState(true);
      putAway = () => {
        setIsShown(false);
      };
      return isShown ? <PlayButton film={{ fileId: 4 }} words="Play" /> : null;
    }
    await casting({}, "rail", <Page />);
    await settleUntil(() => document.querySelector(".play-button") !== null);
    expect(mainButton()).toBeNull();
    act(() => {
      putAway?.();
    });
    await settleUntil(() => mainButton() !== null);
    expect(mainButton()?.textContent).toBe("Remote");
  });

  it("opens the host's session panel by Session: Invite, which opens the invite's dialog, and no Leave", async () => {
    await hosting(withAGuest);
    const panel = await opened(sessionButton());
    expect(panel.querySelector("h2")?.textContent).toBe("Watch Together");
    expect(buttonWithText(panel, "Leave")).toBeUndefined();
    await click(buttonWithText(panel, "Invite someone"));
    await settleUntil(
      () =>
        document.querySelector('dialog[open][aria-label="Invite someone to watch with you"]') !==
        null,
    );
    expect(
      document.querySelector('dialog[open][aria-label="Invite someone to watch with you"]'),
    ).not.toBeNull();
  });

  /** Ends the hosted session from the panel Session opens, the server answering its end with answer. */
  async function endFromThePanel(
    answer: Answers[string],
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({ "DELETE /together/7": answer });
    placed.services.navigation.go({ screen: "browse", library: 1 });
    await settleUntil(() => bar() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7 });
    await opened(sessionButton());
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
  // the host's film played on alone (D389 §1).
  it("closes the session's panel as the session is ended from it, nothing opening it again, the bar gone, and goes home with no word (D385's Also, D389 §1)", async () => {
    const { services } = await endFromThePanel([204, undefined]);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    expect(bar()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()).toBeUndefined();
  });

  // Principles §28: the answer to an end that ended it lost, the second try is answered 404; it showed
  // a problem and said the session ended elsewhere.
  it("takes a session the server no longer has as ended, as its end is tried again, going home with no word", async () => {
    const { services } = await endFromThePanel(refusal(404, "notFound"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()).toBeUndefined();
  });

  it("draws a session with nothing playing as the session's bar: who waits, no transport, its left zone opening the panel", async () => {
    await hosting(withAGuest, nothingPlays);
    await settleUntil(() => within().getAttribute("aria-label") === "Watch together");
    expect(within().querySelector(".now-playing__title")?.textContent).toBe(
      "Watching together · nothing playing",
    );
    expect(within().querySelector(".now-playing__state")?.textContent).toBe("Ada is waiting");
    expect(within().querySelector(".now-playing__middle")?.children).toHaveLength(0);
    expect(mainButton()).toBeNull();
    expect(opener()?.getAttribute("aria-label")).toBe("Open the session");
    const panel = await opened(opener());
    expect(panel.querySelector("h2")?.textContent).toBe("Watch Together");
  });

  it("says nobody else has joined a session of one with nothing playing", async () => {
    await hosting(welcome.roster, nothingPlays);
    await settleUntil(() => within().getAttribute("aria-label") === "Watch together");
    expect(within().querySelector(".now-playing__state")?.textContent).toBe(
      "Nobody else has joined yet",
    );
  });

  it("draws a phone's card as one press to the remote, saying where it plays, with play beside it and how far along its foot", async () => {
    const { services } = await casting({}, "tabs");
    expect(within().classList.contains("now-playing--compact")).toBe(true);
    expect(castButton()).toBeNull();
    expect(mainButton()).toBeNull();
    expect(within().querySelector(".now-playing__state")?.textContent).toBe(
      "On Fire TV · 1:01 / 10:00",
    );
    expect(within().querySelector("input[type=range]")).toBeNull();
    const progress = within().querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
    expect(buttonNamed(within(), "Play")).toBeDefined();
    expect(buttonNamed(within(), "Back 10 s")).toBeUndefined();
    expect(sessionButton()).toBeNull();
    await click(opener() ?? undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
  });

  it("opens the session's panel as a sheet from Session beside play on a phone's card of a session that plays", async () => {
    await hosting(withAGuest, welcome.group, "tabs");
    await settleUntil(() => sessionButton() !== null);
    expect(within().classList.contains("now-playing--compact")).toBe(true);
    expect(opener()?.tagName).toBe("A");
    expect(buttonNamed(within(), "Play")).toBeDefined();
    const panel = await opened(sessionButton());
    expect(panel.querySelector("h2")?.textContent).toBe("Watch Together");
    expect(panel.classList.contains("modal-dialog--grown")).toBe(false);
    expect(isSessionPanelOpen()).toBe(true);
  });

  it("opens the session's panel from a phone's card of a session where nothing plays", async () => {
    await hosting(welcome.roster, nothingPlays, "tabs");
    await settleUntil(() => opener()?.tagName === "BUTTON");
    const panel = await opened(opener());
    expect(panel.querySelector("h2")?.textContent).toBe("Watch Together");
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
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});
