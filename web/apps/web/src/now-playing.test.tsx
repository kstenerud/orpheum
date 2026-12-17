// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { LiveProvider } from "./live.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import { currentNotice } from "./notice.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { resumes } from "./router.ts";
import { openSessionCard, sessionCardShown } from "./session-card-open.ts";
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

describe("the bar of what plays elsewhere and its session card (D722 §6, §7)", () => {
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

  /** The names of the bar's signs, in their order. */
  const signs = (): (string | null)[] =>
    [...(bar()?.querySelectorAll(".now-playing__sign") ?? [])].map((sign) =>
      sign.getAttribute("aria-label"),
    );

  /** The bar once its code has loaded, a cast on: the live connection saying it, its session welcomed. */
  async function casting(
    answers: Answers = {},
    form: Exclude<NavigationForm, "television"> = "rail",
  ): Promise<Awaited<ReturnType<typeof place>>> {
    const placed = await place(answers, form);
    await placed.sockets.live.say({ type: "sending", sending });
    await settleUntil(() => bar() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say(welcome);
    return placed;
  }

  /** The bar once its code has loaded, this tab hosting session 7, its panel welcomed with roster. */
  async function hosting(
    roster: typeof welcome.roster | typeof withAGuest = welcome.roster,
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place();
    await settleUntil(() => bar() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7, roster });
    return placed;
  }

  /** The session card, opened by the bar's sign whose name starts with name. */
  async function cardBy(name: string): Promise<HTMLDialogElement> {
    const sign = [...(bar()?.querySelectorAll<HTMLElement>("button") ?? [])].find(
      (each) => each.getAttribute("aria-label")?.startsWith(name) === true,
    );
    await click(sign);
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog === null) {
      throw new Error(`no card opened by ${name}`);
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

  it("shows a cast's bar: the film, leading to its player, its controls, and the cast's sign by its device's name alone", async () => {
    await casting();
    const shown = bar() ?? document.createElement("div");
    expect(shown.getAttribute("aria-label")).toBe("Now playing");
    const film = shown.querySelector("a.now-playing__film") ?? document.createElement("a");
    expect(film.getAttribute("aria-label")).toBe("Open the player: Metropolis");
    expect(film.getAttribute("href")).toBe("/play/4");
    expect(film.querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
    expect(signs()).toEqual(["Casting to Fire TV: the session card"]);
    expect(shown.querySelector(".now-playing__sign-text")?.textContent).toBe("Fire TV");
    expect(buttonNamed(shown, "Play")).toBeDefined();
    expect(shown.querySelector("input[type=range]")).not.toBeNull();
  });

  it("goes as the cast ends, and comes back for the next", async () => {
    const { sockets } = await casting();
    await sockets.live.say({ type: "sending" });
    expect(bar()).toBeNull();
    await sockets.live.say({ type: "sending", sending: { ...sending, castId: 10 } });
    await settleUntil(() => bar() !== null);
    expect(signs()).toEqual(["Casting to Fire TV: the session card"]);
  });

  it("shows a ready receiver's bar with nothing playing: no way to a player, no controls", async () => {
    const { sockets } = await place();
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => bar() !== null);
    expect(bar()?.querySelector(".now-playing__title")?.textContent).toBe("Nothing playing");
    expect(bar()?.querySelector("a")).toBeNull();
    expect(buttonNamed(bar() ?? document.body, "Play")).toBeUndefined();
    expect(signs()).toEqual(["Casting to Fire TV: the session card"]);
  });

  it("shows a hosted session's bar: its film by the session's name for it, and Watch Together's sign by its count of people, no cast's", async () => {
    await hosting(withAGuest);
    await settleUntil(() => bar()?.querySelector("a.now-playing__film") !== null);
    expect(bar()?.querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
    expect(bar()?.querySelector("a.now-playing__film")?.getAttribute("href")).toBe("/play/4");
    expect(signs()).toEqual(["Watching together, 2 in the session: the session card"]);
    expect(bar()?.querySelector(".now-playing__sign-text")?.textContent).toBe("2");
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

  it("shows both signs, the cast's first, while this tab casts the session it hosts", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const { sockets } = await place();
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => signs().length === 2);
    expect(signs()).toEqual([
      "Casting to Fire TV: the session card",
      "Watching together, 1 in the session: the session card",
    ]);
    expect(bar()?.querySelector(".now-playing__title")?.textContent).toBe("Metropolis");
  });

  it("shows a guest's bar for the session joined, by its sign, on a role that may not host", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const { sockets } = await place();
    await settleUntil(() => bar() !== null);
    await sockets.session.accept();
    await sockets.session.say({
      ...welcome,
      sessionId: 8,
      memberId: 3,
      isHost: false,
      roster: withAGuest,
    });
    expect(signs()).toEqual(["Watching together, 2 in the session: the session card"]);
    expect(bar()?.querySelector(".now-playing__title")?.textContent).toBe("A film");
    const card = await cardBy("Watching together");
    expect(card.querySelector("#session-card-together")?.textContent).toBe(
      "Watching together with owner",
    );
    expect(buttonWithText(card, "Invite")).toBeUndefined();
    expect(buttonWithText(card, "Leave")).toBeDefined();
  });

  it("sends the bar's Play to the receiver, over the cast's session", async () => {
    const { sockets } = await casting();
    const before = sockets.session.heard.length;
    await click(buttonNamed(bar() ?? document.body, "Play"));
    expect(sockets.session.heard.slice(before)).toEqual([
      expect.objectContaining({ type: "command", command: "play" }),
    ]);
  });

  it("opens the session card by the cast's sign, over the page, which stays: what plays and how far, where, Change device, Stop casting and the way back to the player", async () => {
    const { services, sockets, heard } = await casting({
      "POST /me/casts/9/end": [200, { positionMs: 61_000, isPlaying: false }],
    });
    services.navigation.go({ screen: "home" });
    const card = await cardBy("Casting to");
    expect(card.querySelector("h2")?.textContent).toBe("What is playing");
    expect(card.querySelector(".session-card__title")?.textContent).toBe("Metropolis");
    expect(card.querySelector(".session-card__place")?.textContent).toBe("1:01 of 10:00");
    expect(card.querySelector("#session-card-cast")?.textContent).toBe("Playing on Fire TV");
    expect(card.querySelector("#session-card-together")).toBeNull();
    expect(card.querySelector("a.session-card__back")?.getAttribute("href")).toBe("/play/4");
    expect(card.querySelector("a.session-card__back")?.textContent).toBe("Back to the player");
    expect(buttonWithText(card, "Change device")).toBeDefined();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    await click(buttonWithText(card, "Stop casting"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/9/end"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    // The cast over, the card closes with the bar.
    await sockets.live.say({ type: "sending" });
    expect(sessionCardShown()).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(bar()).toBeNull();
  });

  it("closes the card as its way back to the player moves the page", async () => {
    const { services } = await casting();
    const card = await cardBy("Casting to");
    await click(card.querySelector<HTMLElement>("a.session-card__back"));
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("shows the devices in the card's place by Change device, the film to move there from where it stands, and keeps them through the end of the cast they replace", async () => {
    const { sockets } = await casting();
    const card = await cardBy("Casting to");
    await click(buttonWithText(card, "Change device"));
    expect(sessionCardShown()).toEqual({
      part: "devices",
      film: { fileId: 4, start: { kind: "at", atMs: 61_000 }, isPaused: true },
    });
    const devices = document.querySelector<HTMLDialogElement>("dialog[open]");
    expect(devices?.querySelector("h2")?.textContent).toBe("Play on another device");
    await settleUntil(() => devices?.textContent.includes("None of your other devices") === true);
    // The server ends the old cast as the new one is asked (D520 §1): the devices stay to say it.
    await sockets.live.say({ type: "sending" });
    expect(bar()).toBeNull();
    expect(document.querySelector("dialog[open] h2")?.textContent).toBe("Play on another device");
    // The new cast taken, they close, and its bar shows.
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, castId: 10, receiverDeviceId: 3, receiverName: "Attic TV" },
    });
    await settleUntil(() => bar() !== null);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(signs()).toEqual(["Casting to Attic TV: the session card"]);
  });

  it("shows the host's session in the card: who watches, and Invite, which shows the session's own dialog in the card's place", async () => {
    await hosting(withAGuest);
    const card = await cardBy("Watching together");
    expect(card.querySelector("#session-card-cast")).toBeNull();
    expect(card.querySelector("#session-card-together")?.textContent).toBe(
      "Watching together with Ada",
    );
    expect(buttonWithText(card, "Leave")).toBeUndefined();
    await click(buttonWithText(card, "Invite"));
    await settleUntil(
      () => document.querySelector("dialog[open]")?.textContent.includes("Invite someone") === true,
    );
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
  });

  /** Ends the hosted session from the card's Invite, the server answering its end with answer. */
  async function endFromTheCard(
    answer: Answers[string],
  ): Promise<Awaited<ReturnType<typeof place>>> {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const placed = await place({ "DELETE /together/7": answer });
    placed.services.navigation.go({ screen: "browse", library: 1 });
    await settleUntil(() => bar() !== null);
    await placed.sockets.session.accept();
    await placed.sockets.session.say({ ...welcome, sessionId: 7 });
    await click(buttonWithText(await cardBy("Watching together"), "Invite"));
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
  it("closes the session's dialog as the session is ended from it, nothing opening it again, the bar gone, and goes home with no word (D385's Also, D389 §1)", async () => {
    const { services } = await endFromTheCard([204, undefined]);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(sessionCardShown()).toBeUndefined();
    expect(bar()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()).toBeUndefined();
  });

  // Principles §28: the answer to an end that ended it lost, the second try is answered 404; it showed
  // a problem and said the session ended elsewhere.
  it("takes a session the server no longer has as ended, as its end is tried again, going home with no word", async () => {
    const { services } = await endFromTheCard(refusal(404, "notFound"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()).toBeUndefined();
  });

  it("says nobody else has joined a session of one", async () => {
    await hosting();
    const card = await cardBy("Watching together");
    expect(card.querySelector("#session-card-together")?.textContent).toBe(
      "Watching together: nobody else has joined yet",
    );
  });

  it("draws a phone's bar as one press that opens the card, saying where it plays, with Play beside it and how far along", async () => {
    await casting({}, "tabs");
    expect(bar()?.classList.contains("now-playing--compact")).toBe(true);
    expect(signs()).toEqual([]);
    expect(bar()?.querySelector(".now-playing__state")?.textContent).toBe("On Fire TV");
    expect(bar()?.querySelector("input[type=range]")).toBeNull();
    const progress = bar()?.querySelector<HTMLProgressElement>("progress.now-playing__progress");
    expect([progress?.value, progress?.max]).toEqual([61_000, 600_000]);
    expect(buttonNamed(bar() ?? document.body, "Play")).toBeDefined();
    const card = await cardBy("Metropolis: the session card");
    expect(card.querySelector("#session-card-cast")?.textContent).toBe("Playing on Fire TV");
  });

  it("closes a card left open once nothing it shows is on", async () => {
    await hosting();
    act(() => {
      openSessionCard();
    });
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(sessionCardShown()).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});
