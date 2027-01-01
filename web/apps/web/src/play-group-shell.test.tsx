// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { RosterMember } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resumes, startAt } from "./router.ts";
import { App } from "./app.tsx";
import { createNavigation } from "./navigation.ts";
import { dismissNotice, currentNotice, showNotice } from "./notice.ts";
import {
  buttonWithText,
  leaveAsAGuest,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  wordsWithoutChips,
} from "./test-dom.tsx";
import {
  keptSockets,
  linkGuest,
  onTheGroupsFilm,
  signedInGuest,
  welcome,
} from "./test-group-guest.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { liveAndSession, iceOfSessionOne } from "./test-together.ts";
import { TogetherNews } from "./together-news.tsx";
import { HostsSessionPanel } from "./together-people.tsx";
import { isSessionPanelOpen } from "./session-panel-open.ts";
import type { SessionState } from "./session-store.ts";
import type { SessionDetails } from "./hosted-details.ts";
import { atPhoneWidth } from "./test-phone-width.ts";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
});

describe("a signed-in guest in a Watch Together session (D372 §9, D384 §2)", () => {
  // A phone, whose shell has the tabs: the session is the same in the shell of any form (D722 §1).
  atPhoneWidth({ vi, beforeEach, afterEach });
  it("waits on their page, in the shell, while the group plays nothing, no dialog opened, and moves to the Play page of the film the host starts (VQ193)", async () => {
    const { services, sockets } = signedInGuest("/together");
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0); // what the group plays
    await sockets.session.acceptEach();
    await sockets.session.say(welcome);
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    await click(buttonWithText(container, "Tap to continue"));
    await sockets.session.acceptEach();
    await sockets.session.say(welcome);
    expect(services.navigation.route()).toEqual({ screen: "together" });
    expect(container.textContent).toContain("Waiting for the host to start a film.");
    // No tabs on a guest's page (the owner, 2026-12-21), nor anything of the session beside the
    // film: the bar's pill works it (D752 §4), and its heading is said, not shown.
    expect(container.querySelector("nav.navigation")).toBeNull();
    expect(container.querySelector(".together-panel")).toBeNull();
    expect(container.querySelector("h1.together-viewer__heading--said")?.textContent).toBe(
      "Watching together",
    );
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector("dialog")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    // The bar stands here as on every page (D752 §2), reading the page's one connection.
    expect(container.querySelector(".now-playing")).not.toBeNull();
    // The guest's page is a video device by its credential, on the page's one connection (D759),
    // whichever of the bar and the page held it first: the bar's code comes in a chunk of its own,
    // after the page (now-playing-place-code.tsx). Opened by the bar, the hello says "panel" and the
    // page says "video" as it holds it; opened by the page, the hello says "video" itself. Its voice
    // says "both" beside it either way.
    expect(sockets.session.openedCount()).toBe(1);
    const hellos = sockets.session.heard.filter((each) => each["type"] === "hello");
    expect(hellos[0]).toEqual(expect.objectContaining({ credential: "viewer-credential" }));
    const said = sockets.session.heard.filter((each) =>
      ["hello", "role"].includes(String(each["type"])),
    );
    expect(said.map((each) => each["role"])).toContain("video");
    await sockets.session.say({
      type: "group",
      seq: 2,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => services.navigation.route().screen === "play");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(isSessionPanelOpen()).toBe(false);
    mounted.unmount();
  });

  it("lands on the Play page of the group's film from the join, no dialog opened (VQ193)", async () => {
    const { services, sockets } = signedInGuest("/t#89abcdefghjkmnpqrstvwxyz01234", {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [
        200,
        { sessionId: 1, memberId: 2, membershipCredential: "viewer-credential", locator: "" },
      ],
    });
    window.localStorage.clear(); // not a member yet: the link joins
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Join") !== undefined);
    await settleUntil(() => container.textContent.includes("You'll join as Gran"));
    await click(buttonWithText(container, "Join"));
    await settleUntil(() => sockets.session.openedCount() > 0); // what the group plays
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => services.navigation.route().screen === "play");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(container.querySelector("dialog")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("viewer-credential");
    mounted.unmount();
  });

  // Held on the group's film while in the session (P16, D787 §7): play-group-held.test.tsx's.
  it("goes to the Play page of the group's film from another of the app's pages opened at its address, a member still (P16, D787 §7)", async () => {
    const { services, sockets } = signedInGuest("/about");
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0); // what the group plays
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => services.navigation.route().screen === "play");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(mounted.container.querySelector("dialog[open]")).toBeNull();
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("viewer-credential");
    mounted.unmount();
  });

  it("has one Talk on the group's film, the guest's own voice, over the film and in no bar, no bar being drawn on a Play page (the owner, 2026-12-21; D913 §2)", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices: () => Promise.resolve([{ kind: "audioinput" }]) },
    });
    try {
      const { mounted } = await onTheGroupsFilm(<App />);
      const talks = (): Element[] => [...document.querySelectorAll(".together-voice__talk")];
      await settleUntil(() => talks().length > 0);
      expect(talks()).toHaveLength(1);
      expect(talks()[0]?.closest(".now-playing")).toBeNull();
      expect(document.querySelector(".now-playing")).toBeNull();
      mounted.unmount();
    } finally {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });

  it("leaves from the session's panel, opened by the bar's pill: the page staying, told so, the membership forgotten, the panel closed (the owner's 11-20 finding 2, 2026-11-07; R25)", async () => {
    const { services, heard, sockets, mounted } = await onTheGroupsFilm(<App />, {
      "POST /together/leave": [204, undefined],
      // The film's last report, sent before the Leave (FilmUnderTheMembership).
      "POST /playback/t/report": [204, undefined],
    });
    await click(
      mounted.container.querySelector('.session-chip[aria-label^="Playing and watching: "]'),
    );
    // The panel reads the page's one connection, the bar's: it opens none of its own.
    await settleUntil(() => isSessionPanelOpen());
    expect(sockets.session.openedCount()).toBe(1);
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => buttonWithText(document.body, "Leave") !== undefined);
    const before = services.navigation.route();
    await leaveAsAGuest(buttonWithText(document.body, "Leave"));
    await settleUntil(() => currentNotice()?.text === "You left the Watch Together session.");
    expect(services.navigation.route()).toEqual(before);
    expect(services.navigation.route().screen).not.toBe("home");
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/leave");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    expect(document.querySelector('dialog[aria-label="Watch Together"]')).toBeNull();
    mounted.unmount();
  });

  // Moved from play-group-over.test.tsx: the Leave beside the film it pressed is gone (D782 §2).
  it("takes a signed-in guest home whose Leave the server answers with no such session", async () => {
    const { services, sockets, mounted } = await onTheGroupsFilm(<App />, {
      "GET /me/together": [200, { sessions: [] }],
      "POST /together/leave": refusal(404, "notFound"),
      // The film's last report, sent before the Leave (FilmUnderTheMembership).
      "POST /playback/t/report": [204, undefined],
    });
    await click(
      mounted.container.querySelector('.session-chip[aria-label^="Playing and watching: "]'),
    );
    await settleUntil(() => isSessionPanelOpen());
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => buttonWithText(document.body, "Leave") !== undefined);
    await leaveAsAGuest(buttonWithText(document.body, "Leave"));
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The Watch Together session is over.");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    mounted.unmount();
  });

  it("ends a session the server no longer has as the bar asks after it: home, the membership forgotten, the bar idle (the owner's S23, 2026-10-30)", async () => {
    const { services, sockets } = signedInGuest("/about");
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0);
    await sockets.session.accept();
    await sockets.session.refuse();
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(isSessionPanelOpen()).toBe(false);
    // The bar stands on every page (D752 §2): idle, leading to no film of the session's.
    await settleUntil(() => mounted.container.querySelector(".now-playing") !== null);
    expect(mounted.container.querySelector(".now-playing__film-row")).toBeNull();
    mounted.unmount();
  });

  it("goes home from the group's film on its Play page as the host ends the session, in the shell, told why there, the membership forgotten (the owner's S23, staging, 2026-10-30)", async () => {
    const { services, sockets } = signedInGuest("/play/5");
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0); // whose the film is
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    await click(buttonWithText(container, "Tap to continue"));
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    // The own Play page's frame, straight in the Play page's slot, as the own Play page's is
    // (ui-duplicates-audit-2026-12-23.md): no frame of the guest's own between.
    await settleUntil(
      () => container.querySelector('.play-slot > section.play[aria-label="The film"]') !== null,
    );
    expect(container.querySelector(".together-viewer")).toBeNull();
    await sockets.session.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The host ended the Watch Together session.");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(container.querySelector("nav.navigation")).not.toBeNull();
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector('[aria-label="The film"]')).toBeNull();
    expect(container.querySelector("video")).toBeNull();
    mounted.unmount();
  });

  // The playback batch's board 38.
  it("tells a signed-in guest at home who ended the session and how far the group watched, and keeps watching the film on their own from there", async () => {
    const { services, sockets } = signedInGuest("/play/5");
    const mounted = await mount(withServices(<App />, services));
    const atTheEnd = {
      ...welcome,
      group: { state: "paused", positionMs: 2_025_000, rate: 1, fileId: 5 },
    };
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0); // whose the film is
    await sockets.session.acceptEach();
    await sockets.session.say(atTheEnd);
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    await click(buttonWithText(container, "Tap to continue"));
    await sockets.session.acceptEach();
    await sockets.session.say(atTheEnd);
    await sockets.session.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => services.navigation.route().screen === "home");
    const dialog = container.querySelector('dialog[role="alertdialog"]');
    expect(dialog?.querySelector("h2")?.textContent).toBe("Karl ended the session");
    expect(dialog?.textContent).toContain("together up to 33:45.");
    await click(buttonWithText(container, "Keep watching on your own"));
    expect(services.navigation.route()).toEqual({
      screen: "play",
      fileId: 5,
      start: startAt(2_025_000),
    });
    // Played as their own: the membership is gone, and with it the group's page.
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(currentNotice()).toBeUndefined();
    mounted.unmount();
  });

  it("goes home from the Play page of the group's film loaded again after the session ended, told so, never playing the film as their own (the owner's S23, staging, 2026-10-30)", async () => {
    const { services, sockets, heard } = signedInGuest("/play/5");
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    await settleUntil(() => sockets.session.openedCount() > 0); // whose the film is
    await sockets.session.accept();
    await sockets.session.refuse();
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The Watch Together session is over.");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /playback");
    expect(mounted.container.querySelector("nav.navigation")).not.toBeNull();
    expect(mounted.container.querySelector("video")).toBeNull();
    mounted.unmount();
  });

  it("goes on to the Play page of the group's next film in the same connection and voice: nothing closed or opened again, so the others never see them leave and join (the owner, 2026-12-04)", async () => {
    const { services, sockets, opened, mounted } = await onTheGroupsFilm(<App />);
    const before = opened.length;
    const open = opened.filter((socket) => !socket.isClosed);
    // The shell's live connection, and the page's one device, its player's and its voice's.
    expect(open.slice(1).map((socket) => socket.role)).toEqual(["both"]);
    await sockets.session.say({
      type: "group",
      seq: 2,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 6 },
    });
    await settleUntil(() => {
      const route = services.navigation.route();
      return route.screen === "play" && route.fileId === 6;
    });
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 6, start: resumes });
    expect(open.every((socket) => !socket.isClosed)).toBe(true);
    expect(opened).toHaveLength(before);
    // The next film's page, new: no press here is the browser's yet, so it asks for its tap.
    await settleUntil(() => buttonWithText(mounted.container, "Tap to continue") !== undefined);
    expect(open.every((socket) => !socket.isClosed)).toBe(true);
    expect(opened).toHaveLength(before);
    mounted.unmount();
  });

  it("waits on the Play page where they are as the group's film stops, never sent to /together, the stage saying so (D774 §2)", async () => {
    const { services, sockets, opened, mounted } = await onTheGroupsFilm(<App />);
    const open = opened.filter((socket) => !socket.isClosed);
    await sockets.session.say({
      type: "group",
      seq: 2,
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0, event: "stopped", byMemberId: 1 },
    });
    await settleUntil(() =>
      mounted.container.textContent.includes("Waiting for the host to start a film."),
    );
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(mounted.container.querySelector("video")).toBeNull();
    expect(open.every((socket) => !socket.isClosed)).toBe(true);
    mounted.unmount();
  });

  it("keeps Talk, the pill and the way out above the stage as the group's film stops, the guest's Play page waiting for the next (the owner, 2026-12-21; D913 §2)", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices: () => Promise.resolve([{ kind: "audioinput" }]) },
    });
    try {
      const { sockets, mounted } = await onTheGroupsFilm(<App />);
      const talks = (): Element[] => [...document.querySelectorAll(".together-voice__talk")];
      await settleUntil(() => talks().length > 0);
      await sockets.session.say({
        type: "group",
        seq: 2,
        group: {
          state: "idle",
          positionMs: 0,
          rate: 1,
          fileId: 0,
          event: "stopped",
          byMemberId: 1,
        },
      });
      await settleUntil(() =>
        mounted.container.textContent.includes("Waiting for the host to start a film."),
      );
      await settleUntil(() => talks().length > 0);
      expect(talks()).toHaveLength(1);
      const top = mounted.container.querySelector(".together-viewer__waiting-top");
      expect(talks()[0]?.closest(".together-viewer__waiting-top")).toBe(top);
      expect(top?.querySelector(".session-chip")).not.toBeNull();
      expect(top?.querySelector(".player-overlay__up")).not.toBeNull();
      mounted.unmount();
    } finally {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });

  // Held on the group's film (P16, D787 §7), the page's one connection stays (D759) as another of
  // the app's pages is opened and the guest is taken back.
  it("keeps the session's one connection as another of the app's pages is opened from the group's film, the guest taken back to it", async () => {
    const { services, opened, mounted } = await onTheGroupsFilm(<App />);
    const before = opened.length;
    act(() => {
      services.navigation.go({ screen: "about" });
    });
    await settleUntil(() => {
      const route = services.navigation.route();
      return route.screen === "play" && route.fileId === 5;
    });
    await settleUntil(() => buttonWithText(mounted.container, "Tap to continue") !== undefined);
    expect(opened.map((socket) => socket.isClosed)).toEqual([false, false]);
    expect(opened).toHaveLength(before);
    mounted.unmount();
  });

  it("closes the session's connection and voice still as the host ends it", async () => {
    const { services, sockets, opened, mounted } = await onTheGroupsFilm(<App />);
    const sessions = opened.slice(1);
    await sockets.session.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => services.navigation.route().screen === "home");
    await settleUntil(() => sessions.every((socket) => socket.isClosed));
    expect(sessions.every((socket) => socket.isClosed)).toBe(true);
    mounted.unmount();
  });

  it("joins by the link to the Play page of the group's film in one connection: none opened and closed on the way, so the others never see them join, leave and join again (found 2026-12-04)", async () => {
    const { services, sockets } = signedInGuest("/t#89abcdefghjkmnpqrstvwxyz01234", {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [
        200,
        { sessionId: 1, memberId: 2, membershipCredential: "viewer-credential", locator: "" },
      ],
    });
    window.localStorage.clear(); // not a member yet: the link joins
    const kept = keptSockets(sockets.openSocket);
    const mounted = await mount(
      withServices(<App />, { ...services, openTogetherSocket: kept.openSocket }),
    );
    await sockets.live.accept();
    const { container } = mounted;
    await settleUntil(() => container.textContent.includes("You'll join as Gran"));
    await click(buttonWithText(container, "Join"));
    await settleUntil(() => sockets.session.openedCount() > 0);
    await sockets.session.acceptEach();
    const playing = { ...welcome, group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 } };
    await sockets.session.say(playing);
    await settleUntil(() => services.navigation.route().screen === "play");
    // Whatever the Play page opens is answered, until it asks for its tap.
    await settleUntil(() => container.querySelector("[data-screen-loading]") === null);
    await sockets.session.acceptEach();
    await sockets.session.say(playing);
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    await click(buttonWithText(container, "Tap to continue"));
    await sockets.session.acceptEach();
    await sockets.session.say(playing);
    // Heard from the start: the voice takes calls on the page's own device, which plays and talks.
    await settleUntil(() => kept.opened.some((socket) => socket.role === "both"));
    await sockets.session.acceptEach();
    const sessions = kept.opened.slice(1);
    expect(sessions.filter((socket) => socket.isClosed)).toEqual([]);
    // One device of the page's, from the join to the film: never one per part (the bar, the player,
    // the voice), which the others saw as several of this person's.
    expect(sessions.map((socket) => socket.role)).toEqual(["both"]);
    mounted.unmount();
  });

  // The owner, 2026-12-20: "When joining a watch together, it's showing the rest of the UI, which is
  // confusing. They should only have the option to answer the join request."
  it("is asked to answer their link alone, no navigation nor bar, and has the shell back once joined", async () => {
    const { services, sockets } = signedInGuest("/t#89abcdefghjkmnpqrstvwxyz01234", {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [
        200,
        { sessionId: 1, memberId: 2, membershipCredential: "viewer-credential", locator: "" },
      ],
    });
    window.localStorage.clear(); // not a member yet: the link joins
    const mounted = await mount(withServices(<App />, services));
    await sockets.live.accept();
    const { container } = mounted;
    await settleUntil(() => container.textContent.includes("You'll join as Gran"));
    expect(container.querySelector("nav")).toBeNull();
    expect(container.querySelector(".now-playing")).toBeNull();
    await click(buttonWithText(container, "Join"));
    await settleUntil(() => sockets.session.openedCount() > 0);
    await sockets.session.acceptEach();
    await sockets.session.say(welcome);
    // The bar back, and no tabs: a guest's page has none (the owner, 2026-12-21).
    await settleUntil(() => container.querySelector(".now-playing") !== null);
    expect(container.querySelector("nav.navigation")).toBeNull();
    mounted.unmount();
  });

  it("is asked to answer their link alone by link alone too: no bar", async () => {
    const sockets = liveAndSession(1);
    const services = {
      ...servedBy({ ...iceOfSessionOne, "POST /together/join/check": [204, undefined] }),
      navigation: createNavigation(fakePlace("/t#89abcdefghjkmnpqrstvwxyz01234")),
      openTogetherSocket: sockets.openSocket,
    };
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => buttonWithText(mounted.container, "Join") !== undefined);
    expect(mounted.container.querySelector("nav")).toBeNull();
    expect(mounted.container.querySelector(".now-playing")).toBeNull();
    mounted.unmount();
  });

  it("stays a page of its own for a guest by link alone: no banner", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const sockets = liveAndSession(1);
    const services = {
      ...servedBy({ ...iceOfSessionOne, "POST /together/join/check": [204, undefined] }),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: sockets.openSocket,
    };
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => mounted.container.textContent.includes("Tap to continue"));
    expect(mounted.container.querySelector("nav")).toBeNull();
    expect(mounted.container.querySelectorAll("main")).toHaveLength(1);
    mounted.unmount();
  });
});

describe("a guest by link alone on the Play page of the group's film (D740's slice 8)", () => {
  const playing = { ...welcome, group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 } };

  it("goes from their page to the Play page of the film the group plays, bare, a member still", async () => {
    const { services, server } = linkGuest("/together");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0);
    await server.acceptEach();
    await server.say(playing);
    await settleUntil(() => services.navigation.route().screen === "play");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    expect(container.querySelector("nav")).toBeNull();
    expect(container.textContent).not.toContain("Sign in");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("viewer-credential");
    mounted.unmount();
  });

  it("is shown the tab's notice on their page, outside the shell, and dismisses it with OK (D758)", async () => {
    const { services, server } = linkGuest("/together");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0);
    act(() => {
      showNotice("Your microphone could not start.");
    });
    const dialog = (): Element | null => document.querySelector('[role="alertdialog"]');
    expect(dialog()?.textContent).toContain("Your microphone could not start.");
    await click(buttonWithText(document.body, "OK"));
    expect(dialog()).toBeNull();
    expect(currentNotice()).toBeUndefined();
    mounted.unmount();
  });

  it("has the Play page of a film opened at its address, not the sign-in, while the browser keeps their membership", async () => {
    const { services, server } = linkGuest("/play/5");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0); // whose the film is
    await server.acceptEach();
    await server.say(playing);
    const { container } = mounted;
    await settleUntil(() => buttonWithText(container, "Tap to continue") !== undefined);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(container.querySelector("nav")).toBeNull();
    expect(container.textContent).not.toContain("Sign in");
    mounted.unmount();
  });

  it("is told on their page why, the address back at it, as the session ends before it says what it plays", async () => {
    const { services, server } = linkGuest("/play/5");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0); // whose the film is
    await server.acceptEach();
    await server.say({ type: "ended", reason: "ejected" });
    const { container } = mounted;
    await settleUntil(() => services.navigation.route().screen !== "play");
    const words = container.textContent;
    mounted.unmount();
    expect(services.navigation.route()).toEqual({ screen: "together" });
    expect(currentNotice()).toBeUndefined();
    expect(words).toContain("The host removed you from the session.");
  });
});

describe("who lost their connection to the session (D372 §9, D867 §1)", () => {
  const lostAtMs = Date.now() - 3 * 60_000;
  const roster = [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
    { id: 2, name: "Gran", isHost: false, devices: [], lostAtMs },
  ] as unknown as readonly RosterMember[];

  it("says, in who is here, a member whose last device of their own went that their connection was lost", async () => {
    const snapshot = { status: "connected", roster } as unknown as TogetherSnapshot;
    const mounted = await mount(<TogetherNews snapshot={snapshot} />);
    expect(wordsWithoutChips(mounted.container)).toContain(
      "Here: Karl and Gran (Connection lost · 3 min)",
    );
    mounted.unmount();
  });

  it("says so on the host's list of people, once the session is known, and nothing before", async () => {
    const details = {
      sessionId: 1,
      members: [
        { id: 1, name: "Karl", isHost: true },
        { id: 2, name: "Gran", isHost: false, hostNote: "Mum" },
      ],
      links: [],
    } as unknown as SessionDetails;
    const actions = {
      details,
      run: () => undefined,
      onChanged: () => undefined,
      onIssued: () => undefined,
    };
    /** What Gran's row says under her name: the host's own row is first. */
    const gransDetail = (on: Element): string | undefined =>
      on.querySelectorAll(".person-row__detail")[1]?.textContent;
    const unknown = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));
    expect(unknown.container.querySelectorAll(".person-row__name")[1]?.textContent).toBe(
      "Gran (Mum)",
    );
    expect(gransDetail(unknown.container)).toBe("");
    unknown.unmount();
    const session = {
      people: [
        { memberId: 1, name: "Karl", isHost: true, isYou: true, joinOrder: 0 },
        {
          memberId: 2,
          name: "Gran",
          isHost: false,
          isYou: false,
          joinOrder: 1,
          status: { kind: "lost", lostAtMs },
        },
      ],
    } as unknown as SessionState;
    const known = await mount(
      withServices(
        <HostsSessionPanel {...actions} roster={roster} session={session} />,
        servedBy({}),
      ),
    );
    expect(gransDetail(known.container)).toBe("Connection lost · 3 min");
    known.unmount();
  });
});
