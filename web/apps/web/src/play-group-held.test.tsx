// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// A Watch Together guest held on the Play page of the group's film while in the session, and let go
// only by what D787 §7 lists (P16, P18; GuestHeld). The group's next film followed in place, and the
// way to it from another page opened at its address, are play-group-shell.test.tsx's.

import "./i18n.ts";

import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { isChromecastConnecting, startChromecastConnecting } from "./google-cast-connecting.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { resumes } from "./router.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  settleAnswers,
  settleUntil,
} from "./test-dom.tsx";
import { linkGuest, onTheGroupsFilm, welcome } from "./test-group-guest.tsx";
import { withServices } from "./test-services.tsx";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
});

/** The question open on the page, failing where none is. */
async function theQuestion(): Promise<HTMLDialogElement> {
  await settleUntil(() => document.querySelector("dialog[open]") !== null);
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (dialog === null) {
    throw new Error("no question asked");
  }
  return dialog;
}

const isAMember = (): boolean => window.localStorage.getItem("orpheum.together.viewer") !== null;

const onFilm5 = { screen: "play", fileId: 5, start: resumes };

describe("a guest held on the Play page of the group's film (P16, D787 §7)", () => {
  it("asks at the browser's Back, stays by Keep watching, and leaves by Leave, free to go anywhere after", async () => {
    const { services, place, heard, mounted } = await onTheGroupsFilm(<App />, {
      "POST /together/leave": [204, undefined],
      // The film's last report, sent before the Leave (FilmUnderTheMembership).
      "POST /playback/t/report": [204, undefined],
    });
    act(() => {
      place.history.back();
    });
    const asked = await theQuestion();
    expect(asked.textContent).toContain("Leave Watch Together?");
    await click(buttonWithText(asked, "Keep watching"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(services.navigation.route()).toEqual(onFilm5);
    expect(isAMember()).toBe(true);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/leave");
    // Asked again at the next Back, its entry laid again.
    act(() => {
      place.history.back();
    });
    await click(buttonWithText(await theQuestion(), "Leave"));
    await settleUntil(() => !isAMember());
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/leave");
    expect(currentNotice()?.text).toBe("You left the Watch Together session.");
    act(() => {
      services.navigation.go({ screen: "about" });
    });
    await settleUntil(() => services.navigation.route().screen === "about");
    expect(services.navigation.route()).toEqual({ screen: "about" });
    mounted.unmount();
  });

  it("asks nothing as the window closes", async () => {
    const { mounted } = await onTheGroupsFilm(<App />);
    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(false);
    expect(document.querySelector("dialog[open]")).toBeNull();
    mounted.unmount();
  });

  it("is let go as the host removes them: home, free to go anywhere", async () => {
    const { services, sockets, mounted } = await onTheGroupsFilm(<App />);
    await sockets.session.say({ type: "ended", reason: "ejected" });
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(isAMember()).toBe(false);
    act(() => {
      services.navigation.go({ screen: "about" });
    });
    await settleUntil(() => services.navigation.route().screen === "about");
    expect(services.navigation.route()).toEqual({ screen: "about" });
    mounted.unmount();
  });

  it("is let go as their sign-in ends elsewhere: to sign in, not held as a guest by link", async () => {
    const { services, mounted } = await onTheGroupsFilm(<App />, {
      "GET /setup": [200, { isRequired: false }],
    });
    act(() => {
      services.session.signOutBecause("sessionEnded");
    });
    await settleUntil(() => !isAMember());
    await settleUntil(() => mounted.container.textContent.includes("Sign in"));
    expect(mounted.container.querySelector("video")).toBeNull();
    mounted.unmount();
  });

  it("takes a guest by link alone to the group's film from another of the app's pages opened at its address", async () => {
    const { services, server } = linkGuest("/about");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0);
    await server.acceptEach();
    await server.say({
      ...welcome,
      group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 },
    });
    await settleUntil(() => services.navigation.route().screen === "play");
    expect(services.navigation.route()).toEqual(onFilm5);
    expect(mounted.container.textContent).not.toContain("Sign in");
    expect(isAMember()).toBe(true);
    mounted.unmount();
  });
});

/** Their device's cast of the group's film, taken by a receiver. */
const casting = {
  type: "sending",
  sending: {
    castId: 9,
    receiverDeviceId: 2,
    receiverName: "Fire TV",
    fileId: 5,
    itemName: "Metropolis",
    durationMs: 1_440_000,
    isAccepted: true,
  },
};
const castServed = {
  "POST /together/leave": [204, undefined],
  // The film's last report, sent before the Leave (FilmUnderTheMembership).
  "POST /playback/t/report": [204, undefined],
  "GET /files/5/trickplay": [404, {}],
  "GET /me/casts": [200, { casts: [] }],
  "GET /files/5/up-next": [200, {}],
} as const;

describe("a guest held while their device casts the group's film (the owner, staging, 2026-12-22)", () => {
  // No bar is drawn on a Play page (D913 §2): the remote's own way back is the one that asks.
  it("has the remote's way back ask before it leaves, never go Home unasked (D800)", async () => {
    const { services, sockets, heard, mounted } = await onTheGroupsFilm(<App />, castServed);
    await sockets.live.say(casting);
    await settleUntil(() => document.querySelector(".castee-play") !== null);
    expect(mounted.container.querySelector(".now-playing")).toBeNull();
    const remote = mounted.container.querySelector<HTMLElement>(".castee-play");
    if (remote === null) {
      throw new Error("no remote");
    }
    const wayBack = buttonNamed(remote, "Leave");
    if (wayBack === undefined) {
      throw new Error("the remote's way back does not leave");
    }
    await click(wayBack);
    const asked = await theQuestion();
    expect(asked.textContent).toContain("Leave Watch Together?");
    await click(buttonWithText(asked, "Keep watching"));
    expect(services.navigation.route()).toEqual(onFilm5);
    expect(isAMember()).toBe(true);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/leave");
    mounted.unmount();
  });

  it("ends the Google Cast connect on the Play page as the receiver takes the cast, so Stop casting shows none again", async () => {
    const { sockets, mounted } = await onTheGroupsFilm(<App />, castServed);
    const connect = startChromecastConnecting("Attic TV", () => undefined);
    act(() => {
      connect.made(9);
    });
    await sockets.live.say(casting);
    const isOver = !isChromecastConnecting();
    connect.end(); // not to leak into the next test where the fix is reverted
    expect(isOver).toBe(true);
    mounted.unmount();
  });

  it("stays in the session as the page goes, held back to their page, not told it is over", async () => {
    const { services, sockets, heard, mounted } = await onTheGroupsFilm(<App />, castServed);
    // Taken, before the receiver says what it plays: the bar the idle one, which holds no connection.
    await sockets.live.say({
      ...casting,
      sending: { ...casting.sending, fileId: 0, itemName: "", durationMs: 0 },
    });
    await settleUntil(() => document.querySelector(".castee-play") !== null);
    act(() => {
      services.navigation.up({ screen: "home" }, (route) => route.screen === "home");
    });
    await settleUntil(() => services.navigation.route().screen === "together");
    // Its page's code come, which asks the session what plays: what read the closed connection.
    await settleUntil(() => document.querySelector("[data-screen-loading]") === null);
    await settleAnswers();
    expect(isAMember()).toBe(true);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(currentNotice()).toBeUndefined();
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/leave");
    mounted.unmount();
  });
});
