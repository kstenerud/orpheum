// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  currentNotice,
  dismissNotice,
  homeTold,
  showNotice,
  showNoticeOfferingReport,
} from "./notice.ts";
import { NoticeNote } from "./notice-note.tsx";
import { createNavigation } from "./navigation.ts";
import { resumes, startAt } from "./router.ts";
import {
  bodyField,
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { fakePlace, steppingLater, testServices, withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
});

// A page's word for the person on the screen they were taken to, such as why their Watch Together
// session ended (the owner, 2026-10-29).
describe("NoticeNote", () => {
  // The owner, 2026-10-29: the notice that a Watch Together session ended "is a modal popup", not
  // the note at the top of the page.
  it("shows the notice as a modal pop-up, until OK", async () => {
    showNotice("The host ended the Watch Together session.");
    mounted = await mount(withServices(<NoticeNote />, testServices("token", "/")));
    const dialog = mounted.container.querySelector('dialog[role="alertdialog"]');
    expect(dialog?.hasAttribute("open")).toBe(true);
    expect(dialog?.getAttribute("aria-label")).toBe("The host ended the Watch Together session.");
    expect(dialog?.textContent).toContain("The host ended the Watch Together session.");
    expect(mounted.container.querySelector("output")).toBeNull();
    const ok = buttonWithText(mounted.container, "OK");
    expect(ok).toBeDefined();
    await click(ok);
    expect(mounted.container.textContent).toBe("");
    expect(currentNotice()).toBeUndefined();
  });

  it("closes at a press outside it", async () => {
    showNotice("The host ended the Watch Together session.");
    mounted = await mount(withServices(<NoticeNote />, testServices("token", "/")));
    const dialog = mounted.container.querySelector("dialog");
    // On the backdrop: the press reaches the dialog itself, at a point outside its box.
    await act(async () => {
      dialog?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: -10, clientY: -10 }));
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(currentNotice()).toBeUndefined();
  });

  it("shows one given while it is on the page", async () => {
    mounted = await mount(withServices(<NoticeNote />, testServices("token", "/")));
    expect(mounted.container.textContent).toBe("");
    await act(async () => {
      showNotice("You left the Watch Together session.");
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("dialog")?.textContent).toContain(
      "You left the Watch Together session.",
    );
  });

  // The playback batch's board 38, to a guest signed in, who has the film in their own library.
  it("tells a session its host ended by who, how far the group watched, and keeps watching from there", async () => {
    const services = testServices("token", "/");
    showNotice("The host ended the Watch Together session.", {
      hostName: "Karl",
      hostJoinOrder: 0,
      film: { fileId: 5, itemId: undefined, positionMs: 2_025_000 },
    });
    mounted = await mount(withServices(<NoticeNote />, services));
    // Its code loads as it is first shown (together-ended-code.tsx).
    await settleUntil(() => mounted?.container.querySelector("dialog") !== null);
    const dialog = mounted.container.querySelector('dialog[role="alertdialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("Karl ended the session");
    expect(dialog?.querySelector("h2")?.textContent).toBe("Karl ended the session");
    expect(dialog?.querySelector(".person-chip")?.textContent).toBe("K");
    expect(dialog?.textContent).toContain("You watched the film together up to 33:45.");
    expect(buttonWithText(mounted.container, "Close")).toBeDefined();
    await click(buttonWithText(mounted.container, "Keep watching on your own"));
    expect(services.navigation.route()).toEqual({
      screen: "play",
      fileId: 5,
      start: startAt(2_025_000),
    });
    expect(currentNotice()).toBeUndefined();
  });

  it("tells a session ended with no film playing by who ended it alone, and offers only Close", async () => {
    showNotice("The host ended the Watch Together session.", {
      hostName: "Karl",
      hostJoinOrder: 0,
      film: undefined,
    });
    mounted = await mount(withServices(<NoticeNote />, testServices("token", "/")));
    await settleUntil(() => mounted?.container.querySelector("dialog") !== null);
    expect(mounted.container.querySelector("dialog")?.textContent).toContain(
      "Karl ended the session",
    );
    expect(mounted.container.querySelector("dialog")?.textContent).not.toContain("You watched");
    expect(buttonWithText(mounted.container, "Keep watching on your own")).toBeUndefined();
    await click(buttonWithText(mounted.container, "Close"));
    expect(currentNotice()).toBeUndefined();
  });

  it("goes once the screen changes", async () => {
    const services = testServices("token", "/");
    showNotice("The host removed you from the Watch Together session.");
    mounted = await mount(withServices(<NoticeNote />, services));
    expect(mounted.container.textContent).toContain("removed you");
    await act(async () => {
      services.navigation.go({ screen: "browse", library: 1 });
      await Promise.resolve();
    });
    expect(mounted.container.textContent).toBe("");
    expect(currentNotice()).toBeUndefined();
    // Back on the screen it was shown on, it does not come back.
    await act(async () => {
      services.navigation.go({ screen: "home" });
      await Promise.resolve();
    });
    expect(mounted.container.textContent).toBe("");
  });

  // A page holding entries over itself, as Play does while something is open over it, goes home only
  // once the browser has stepped back off them: the notice told meanwhile waits for home, rather than
  // pop up on Play and go as the screen changes (the lead's walk of D870 on staging, 2026-12-26).
  it("told by a page holding entries, shows on home once the page has gone there, and stays", async () => {
    const later = steppingLater(fakePlace("/"));
    const services = {
      ...testServices("token", "/"),
      navigation: createNavigation(later.place, false, false),
    };
    services.navigation.go({ screen: "play", fileId: 30, start: resumes });
    services.navigation.holdBack(() => undefined);
    mounted = await mount(withServices(<NoticeNote />, services));
    await act(async () => {
      homeTold(
        services.navigation,
        "Your place in the Watch Together session moved to another device.",
      );
      await Promise.resolve();
    });
    await act(async () => {
      later.settle();
      await Promise.resolve();
    });
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(mounted.container.textContent).toContain("moved to another device");
    expect(currentNotice()).toBeDefined();
  });

  // D761 §8: the slow-link notice offers the report, made while the evidence is fresh.
  it("offers Report a problem beside its OK, which sends the player's state as it was chosen and gives the notice back", async () => {
    const heard: Heard[] = [];
    const playback = {
      fileId: 1504,
      playbackId: 9,
      positionMs: 61_000,
      quality: "converted",
      state: "stalled",
    };
    let reads = 0;
    showNoticeOfferingReport("The link is too slow.", () => {
      reads += 1;
      return playback;
    });
    mounted = await mount(
      withServices(<NoticeNote />, servedBy({ "POST /problem-reports": [201, { id: 7 }] }, heard)),
    );
    const notice = mounted.container.querySelector('dialog[role="alertdialog"]');
    const buttons = [...(notice?.querySelectorAll("button") ?? [])].map((each) => each.textContent);
    expect(buttons).toEqual(["Report a problem", "OK"]);
    expect(reads).toBe(0);
    await click(buttonWithText(mounted.container, "Report a problem"));
    expect(reads).toBe(1);
    const dialog = mounted.container.querySelector<HTMLElement>(
      'dialog[aria-label="Report a problem"]',
    );
    expect(dialog).not.toBeNull();
    await enter(dialog?.querySelector("textarea"), "it will not play");
    await click(buttonWithText(dialog ?? mounted.container, "Send"));
    const sent = await vi.waitFor(() => {
      const found = heard.find((each) => each.methodAndPath === "POST /problem-reports");
      expect(found).toBeDefined();
      return found!;
    });
    expect(bodyField(sent, "playback")).toEqual(playback);
    // D900 §1: Send closes the report's dialog, and the notice is given back.
    expect(mounted.container.querySelector('dialog[aria-label="Report a problem"]')).toBeNull();
    expect(mounted.container.querySelector('dialog[role="alertdialog"]')?.textContent).toContain(
      "The link is too slow.",
    );
  });

  it("offers no report where it was not given one", async () => {
    showNotice("You left the Watch Together session.");
    mounted = await mount(withServices(<NoticeNote />, testServices("token", "/")));
    expect(buttonWithText(mounted.container, "Report a problem")).toBeUndefined();
  });

  // D870, the owner: "Any time a device in a session has its seat taken, we always pop up a requestor
  // offering to take it back. It makes no difference whether either device is logged in or not."
  it("offers a signed-in guest whose place moved away Take back, by the membership held here", async () => {
    window.localStorage.removeItem("orpheum.together.viewer");
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/take-back": [
          200,
          { sessionId: 1, memberId: 2, membershipCredential: "taken-back", locator: "l" },
        ],
      },
      heard,
      "token",
    );
    homeTold(
      services.navigation,
      "Your place in the Watch Together session moved to another device.",
      {
        moved: { credential: "held-here", link: undefined },
      },
    );
    mounted = await mount(withServices(<NoticeNote />, services));
    await click(buttonWithText(mounted.container, "Take back"));
    await settleUntil(() => currentNotice() === undefined);
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /together/take-back",
      body: { membershipCredential: "held-here" },
    });
    expect(JSON.parse(window.localStorage.getItem("orpheum.together.viewer") ?? "{}")).toEqual({
      sessionId: 1,
      credential: "taken-back",
      locator: "l",
    });
    window.localStorage.removeItem("orpheum.together.viewer");
  });

  // The torture walk, staging, 2026-12-27: the tablet a guest's place had moved to left the session,
  // and Take back on the phone said "That is no longer here: … Go back and try again."
  it("says a place taken back after it was left is gone, not to try again", async () => {
    const services = servedBy(
      {
        "POST /together/take-back": [
          404,
          { error: { code: "notFound", message: "no such member" } },
        ],
      },
      [],
      "token",
    );
    homeTold(
      services.navigation,
      "Your place in the Watch Together session moved to another device.",
      {
        moved: { credential: "held-here", link: undefined },
      },
    );
    const shown = await mount(withServices(<NoticeNote />, services));
    mounted = shown;
    await click(buttonWithText(shown.container, "Take back"));
    await settleUntil(() => shown.container.textContent.includes("is gone"));
    expect(shown.container.textContent).toContain(
      "Your place there is gone: it was left, or the session ended.",
    );
    expect(shown.container.textContent).not.toContain("try again");
  });
});

// D875 §15: a host whose session a restart lost is offered their film again, from where it was left.
describe("a notice offering a film again", () => {
  it("has Play beside its OK, which opens the film's Play page where it was left", async () => {
    const services = testServices("token", "/play/5");
    mounted = await mount(withServices(<NoticeNote />, services));
    await act(async () => {
      homeTold(services.navigation, "The server restarted, so your Watch Together session ended.", {
        play: 5,
      });
      await Promise.resolve();
    });
    const notice = mounted.container.querySelector('dialog[role="alertdialog"]');
    const buttons = [...(notice?.querySelectorAll("button") ?? [])].map((each) => each.textContent);
    expect(buttons).toEqual(["Play", "OK"]);
    await click(buttonWithText(mounted.container, "Play"));
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(currentNotice()).toBeUndefined();
  });
});
