// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// A Watch Together guest held on the Play page of the group's film while in the session, and let go
// only by what D787 §7 lists (P16, P18; GuestHeld). The group's next film followed in place, and the
// way to it from another page opened at its address, are play-group-shell.test.tsx's.

import "./i18n.ts";

import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { currentNotice, dismissNotice } from "./notice.ts";
import { resumes } from "./router.ts";
import { buttonWithText, click, mount, settleUntil } from "./test-dom.tsx";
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
