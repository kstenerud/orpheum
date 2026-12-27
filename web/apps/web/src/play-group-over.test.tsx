// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { beforeEach, describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { createNavigation } from "./navigation.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { noteHostedElsewhere, readHostedElsewhere } from "./session-store.ts";
import {
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import type { Services } from "./services.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";
import { GroupFilmPage } from "./play-group.tsx";

/** The guest's membership of session 1, as their browser keeps it. */
const viewer = { membership: { sessionId: 1, credential: "viewer-credential" } };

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

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
  noteHostedElsewhere(undefined);
});

/**
 * A guest's page back in their session, which the server then ends for reason: signed in by token,
 * the Play page of the group's film (D384 §2); by link alone, their own page.
 */
async function endedFor(
  reason: TogetherEndReason,
  token: string | undefined,
  // Where the page's dead ends go, as the core's start named it: none in a build that suggests none.
  named: { readonly deadEndSite?: string } = { deadEndSite: "https://orpheum-app.com/" },
): Promise<{
  readonly mounted: Mounted;
  readonly services: Services;
  readonly place: ReturnType<typeof fakePlace>;
}> {
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
  const server = fakeTogetherServer();
  const place = fakePlace(token === undefined ? "/together" : "/play/5");
  const services = {
    ...servedBy({ ...iceOfSessionOne, "GET /me/together": [200, { sessions: [] }] }, [], token),
    navigation: createNavigation(place),
    openTogetherSocket: server.openSocket,
    deadEndSite: named.deadEndSite,
  };
  const mounted = await mount(
    withServices(
      token === undefined ? <GuestsWayIn frame={linkGuestsFrame} /> : <GroupFilmPage {...viewer} />,
      services,
    ),
  );
  // A guest back in the session taps through its first page (TapToContinue).
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(welcome);
  await server.say({ type: "ended", reason });
  return { mounted, services, place };
}

// A page that said only "You can close this page" stopped a signed-in guest's app as their session
// ended (the owner, 2026-10-29): they go home, told why there.
describe("a Watch Together guest's page as their session ends", () => {
  it("takes a signed-in guest home, with a notice of why", async () => {
    const { mounted, services } = await endedFor("hostEnded", "signed-in-token");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()?.text).toBe("The host ended the Watch Together session.");
    expect(mounted.container.textContent).not.toContain("You can close this page");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    mounted.unmount();
  });

  // D867 §13, the owner: "Always offer take back."
  it("takes a signed-in guest whose place moved away home, the place noted as taken from here for Take back", async () => {
    const { mounted, services } = await endedFor("movedAway", "signed-in-token");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()?.text).toContain("Your place in");
    // Taken back by the membership held here, whoever holds the place now (D870).
    expect(currentNotice()?.moved).toEqual({ credential: "viewer-credential", link: undefined });
    expect(readHostedElsewhere()).toEqual({
      sessionId: 1,
      deviceName: undefined,
      isGuest: true,
      isTakenFrom: true,
    });
    mounted.unmount();
  });

  it("takes a signed-in guest home whose session the server no longer has, as after its restart, not to a page saying the address has no invitation (the owner's Mac, staging, 2026-10-29)", async () => {
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        { ...iceOfSessionOne, "GET /me/together": [200, { sessions: [] }] },
        [],
        "signed-in-token",
      ),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(currentNotice()?.text).toBe("The Watch Together session is no longer there.");
    expect(mounted.container.textContent).not.toContain("no invitation");
    mounted.unmount();
  });

  // Principles §28: a failed ask took the guest home saying the session was no longer there.
  it("says a failed ask for a signed-in guest's sessions, keeping them here, and asks again by its button", async () => {
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "GET /me/together": [refusal(503, "unavailable"), [200, { sessions: [] }]],
        },
        [],
        "signed-in-token",
      ),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await settleUntil(() => mounted.container.querySelector("[role=alert]") !== null);
    expect(services.navigation.route().screen).toBe("together");
    expect(currentNotice()).toBeUndefined();
    await click(buttonWithText(mounted.container, "Try again"));
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The Watch Together session is no longer there.");
    mounted.unmount();
  });

  it("keeps a signed-in guest sent away for the host's connection on the page, with Join again (D286 §5)", async () => {
    const { mounted, services } = await endedFor("uploadFull", "signed-in-token");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 5, start: resumes });
    expect(currentNotice()).toBeUndefined();
    expect(buttonWithText(mounted.container, "Join again")).toBeDefined();
    expect(window.localStorage.getItem("orpheum.together.viewer")).not.toBeNull();
    mounted.unmount();
  });

  it("tells a guest by link alone their session is over on their page loaded again, not that it has no invitation (staging, 2026-10-29)", async () => {
    const { mounted } = await endedFor("gone", undefined);
    mounted.unmount();
    // The page loaded again, as an update reloads it: the membership is forgotten, the link spent.
    const again = await mount(
      withServices(<GuestsWayIn frame={linkGuestsFrame} />, {
        ...servedBy({ ...iceOfSessionOne }, [], undefined),
        navigation: createNavigation(fakePlace("/together")),
        openTogetherSocket: fakeTogetherServer().openSocket,
      }),
    );
    expect(again.container.textContent).toContain("This session is over.");
    expect(again.container.textContent).not.toContain("no invitation");
    again.unmount();
  });

  it("asks a guest by link alone on their page again for a link opened after their session ended", async () => {
    const { mounted } = await endedFor("gone", undefined);
    mounted.unmount();
    const again = await mount(
      withServices(<GuestsWayIn frame={linkGuestsFrame} />, {
        ...servedBy(
          { ...iceOfSessionOne, "POST /together/join/check": [204, undefined] },
          [],
          undefined,
        ),
        navigation: createNavigation(fakePlace("/t#789abcdefghjkmnpqrstvwxyz0123")),
        openTogetherSocket: fakeTogetherServer().openSocket,
      }),
    );
    expect(buttonWithText(again.container, "Join")).toBeDefined();
    again.unmount();
  });

  it("tells a guest by link alone on the page itself, having nowhere else to go", async () => {
    const { mounted, services } = await endedFor("ejected", undefined);
    expect(services.navigation.route()).toEqual({ screen: "together" });
    expect(currentNotice()).toBeUndefined();
    expect(mounted.container.textContent).toContain("The host removed you from the session.");
    mounted.unmount();
  });

  it.each<[TogetherEndReason, string]>([
    ["hostEnded", "Karl ended the session"],
    ["ejected", "The host removed you from the session."],
    ["gone", "This session is over."],
  ])(
    "tells a guest by link alone in a dialog that the session ended (%s), whose OK goes to exactly the site the core's start named (D778 §4, D807 §3)",
    async (reason, told) => {
      const { mounted, place } = await endedFor(reason, undefined);
      await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
      expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(told);
      // Its OK is the way on, so it no longer says the page may close (D778 §4).
      expect(document.body.textContent).not.toContain("You can close this page");
      expect(window.sessionStorage.getItem("orpheum.together.endedHere")).not.toBeNull();
      await click(buttonWithText(document.body, "OK"));
      expect(place.left).toEqual(["https://orpheum-app.com/"]);
      expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
      mounted.unmount();
    },
  );

  it("sends a guest who joined by their link, once the session ends, to the site the core's start named, as neither the check nor the join names one (D807 §2)", async () => {
    const server = fakeTogetherServer();
    const place = fakePlace("/t#789abcdefghjkmnpqrstvwxyz0123");
    const mounted = await mount(
      withServices(<GuestsWayIn frame={linkGuestsFrame} />, {
        ...servedBy(
          {
            ...iceOfSessionOne,
            "POST /together/join/check": [204, undefined],
            "POST /together/join": [
              200,
              {
                sessionId: 1,
                memberId: 2,
                membershipCredential: "viewer-credential",
                locator: "l",
              },
            ],
          },
          [],
          undefined,
        ),
        navigation: createNavigation(place),
        openTogetherSocket: server.openSocket,
        deadEndSite: "https://orpheum-app.com/",
      }),
    );
    await settleUntil(() => mounted.container.querySelector("input") !== null);
    await enter(mounted.container.querySelector("input"), "Gran");
    await click(buttonWithText(mounted.container, "Join"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    await click(buttonWithText(document.body, "OK"));
    expect(place.left).toEqual(["https://orpheum-app.com/"]);
    mounted.unmount();
  });

  // The owner, 2026-12-23: "some of those redirects end up in a URL that doesn't resolve" (D807 §4).
  it("goes nowhere from a guest by link's OK where no site was named, and says the page can be closed", async () => {
    const { mounted, place } = await endedFor("hostEnded", undefined, {});
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    await click(buttonWithText(document.body, "OK"));
    expect(place.left).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(mounted.container.textContent).toContain("You can close this page.");
    expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
    mounted.unmount();
  });

  it("goes on as OK does where a guest by link closes the dialog by Escape, the page under it having nowhere to go (D778 §4)", async () => {
    const { mounted, place } = await endedFor("hostEnded", undefined);
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    await fire(document.querySelector("dialog"), new Event("cancel", { cancelable: true }));
    expect(place.left).toEqual(["https://orpheum-app.com/"]);
    expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
    mounted.unmount();
  });

  // VQ580's walk on staging, 2026-12-26: a guest who left from the Play page was told only that the
  // session was over.
  it.each<[TogetherEndReason, string]>([
    ["left", "You left the session."],
    ["ejected", "The host removed you from the session."],
    ["hostEnded", "The host ended the session."],
  ])(
    "still says why the session ended (%s) on the guest's page mounted afresh, as the Play page gives way to it",
    async (reason, told) => {
      const { mounted, services } = await endedFor(reason, undefined);
      await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
      mounted.unmount();
      const again = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
      await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
      expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(told);
      again.unmount();
    },
  );

  it("keeps Join again, and no dialog, for a guest by link sent away for the host's connection (D778 §4)", async () => {
    const { mounted, place } = await endedFor("uploadFull", undefined);
    expect(buttonWithText(mounted.container, "Join again")).toBeDefined();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(place.left).toEqual([]);
    mounted.unmount();
  });
});

// D867 §12: "A guest's place moving by their link: the old device says the place has moved and offers
// a button to take it back." Taken back by the membership held here (D870).
describe("a guest by link alone whose place moved to another device by its link", () => {
  /**
   * The guest's page, back in session 1 by the link it joined by and holding its place by viewer
   * (a locator too where it has one), whose place then moves away; takenBack is what Take back
   * answers.
   */
  async function movedAway(
    viewer: Record<string, unknown> = {
      sessionId: 1,
      credential: "viewer-credential",
      link: "the-link",
    },
    takenBack: Record<string, unknown> = {
      sessionId: 1,
      memberId: 2,
      membershipCredential: "taken-back",
      locator: "l",
    },
  ): Promise<{
    readonly mounted: Mounted;
    readonly heard: Heard[];
    readonly services: Services;
  }> {
    window.localStorage.setItem("orpheum.together.viewer", JSON.stringify(viewer));
    const heard: Heard[] = [];
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/take-back": [200, takenBack],
        },
        heard,
        undefined,
      ),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "movedAway" });
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    return { mounted, heard, services };
  }

  it("offers Take back, which moves the place back here by the membership held here, asking nothing, and keeps the new one with the link", async () => {
    const { mounted, heard } = await movedAway();
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    // Whoever opened the link may not be them, so it says the place moved, not that they moved it
    // (D867 §12, §13).
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      "Your place in this session moved to another device",
    );
    await click(buttonWithText(document.body, "Take back"));
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /together/take-back",
      body: { membershipCredential: "viewer-credential" },
    });
    expect(JSON.parse(window.localStorage.getItem("orpheum.together.viewer") ?? "{}")).toEqual({
      sessionId: 1,
      credential: "taken-back",
      locator: "l",
      link: "the-link",
    });
    await settleUntil(() => document.querySelector('[role="alertdialog"]') === null);
    expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
    mounted.unmount();
  });

  it("keeps the locator it held the place by where Take back binds the same membership again and names none (D871 §3)", async () => {
    const { mounted } = await movedAway(
      { sessionId: 1, credential: "viewer-credential", locator: "the-locator", link: "the-link" },
      { sessionId: 1, memberId: 2, membershipCredential: "viewer-credential", locator: "" },
    );
    await click(buttonWithText(document.body, "Take back"));
    await settleUntil(() => document.querySelector('[role="alertdialog"]') === null);
    expect(JSON.parse(window.localStorage.getItem("orpheum.together.viewer") ?? "{}")).toEqual({
      sessionId: 1,
      credential: "viewer-credential",
      locator: "the-locator",
      link: "the-link",
    });
    mounted.unmount();
  });

  it("still says the place moved, with Take back, as the page comes back after the move (VQ581, staging, 2026-12-26)", async () => {
    const { mounted, heard, services } = await movedAway();
    // The guest's Play page gives way to their own as the place moves (useHeldLinkGuest): the page is
    // mounted afresh, with the membership already forgotten, and reads the end from the tab.
    mounted.unmount();
    const again = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      "Your place in this session moved to another device",
    );
    await click(buttonWithText(document.body, "Take back"));
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /together/take-back",
      body: { membershipCredential: "viewer-credential" },
    });
    expect(window.sessionStorage.getItem("orpheum.together.movedAwayLink")).toBeNull();
    expect(window.sessionStorage.getItem("orpheum.together.movedAwayCredential")).toBeNull();
    again.unmount();
  });

  it("offers no Take back for a session that ended otherwise", async () => {
    const { mounted } = await endedFor("hostEnded", undefined);
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    expect(buttonWithText(document.body, "Take back")).toBeUndefined();
    mounted.unmount();
  });
});
