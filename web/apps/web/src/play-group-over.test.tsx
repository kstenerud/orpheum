// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { beforeEach, describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { createNavigation } from "./navigation.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import {
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Mounted,
} from "./test-dom.tsx";
import type { Services } from "./services.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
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
});

/**
 * A guest's page back in their session, which the server then ends for reason: signed in by token,
 * the Play page of the group's film (D384 §2); by link alone, their own page.
 */
async function endedFor(
  reason: TogetherEndReason,
  token: string | undefined,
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
  };
  const mounted = await mount(
    withServices(token === undefined ? <GuestsWayIn /> : <GroupFilmPage {...viewer} />, services),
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
    const mounted = await mount(withServices(<GuestsWayIn />, services));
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
    const mounted = await mount(withServices(<GuestsWayIn />, services));
    await settleUntil(() => mounted.container.querySelector("[role=alert]") !== null);
    expect(services.navigation.route().screen).toBe("together");
    expect(currentNotice()).toBeUndefined();
    await click(buttonWithText(mounted.container, "Try again"));
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The Watch Together session is no longer there.");
    mounted.unmount();
  });

  it("takes a signed-in guest home whose Leave the server answers with no such session", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "GET /me/together": [200, { sessions: [] }],
          "POST /together/leave": refusal(404, "notFound"),
        },
        [],
        "signed-in-token",
      ),
      navigation: createNavigation(fakePlace("/play/5")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GroupFilmPage {...viewer} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await click(buttonWithText(mounted.container, "Leave"));
    await settleUntil(() => services.navigation.route().screen === "home");
    expect(currentNotice()?.text).toBe("The Watch Together session is over.");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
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
      withServices(<GuestsWayIn />, {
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
      withServices(<GuestsWayIn />, {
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
    "tells a guest by link alone in a dialog that the session ended (%s), whose OK goes where every dead end goes (D778 §4)",
    async (reason, told) => {
      const { mounted, place } = await endedFor(reason, undefined);
      await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
      expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(told);
      // Its OK is the way on, so it no longer says the page may close (D778 §4).
      expect(document.body.textContent).not.toContain("You can close this page");
      expect(window.sessionStorage.getItem("orpheum.together.endedHere")).not.toBeNull();
      await click(buttonWithText(document.body, "OK"));
      expect(place.left).toEqual(["https://www.google.com"]);
      expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
      mounted.unmount();
    },
  );

  it("sends a guest by link whose session ended to the site their join named, the link's check naming another (D781)", async () => {
    // A guest joins by their link, whose join names the project's site; the check names an older one,
    // as a browser kept from an earlier build's site would.
    const server = fakeTogetherServer();
    const place = fakePlace("/t#789abcdefghjkmnpqrstvwxyz0123");
    const mounted = await mount(
      withServices(<GuestsWayIn />, {
        ...servedBy(
          {
            ...iceOfSessionOne,
            "POST /together/join/check": [200, { website: "https://old.example" }],
            "POST /together/join": [
              200,
              {
                sessionId: 1,
                memberId: 2,
                membershipCredential: "viewer-credential",
                locator: "l",
                website: "https://project.example",
              },
            ],
          },
          [],
          undefined,
        ),
        navigation: createNavigation(place),
        openTogetherSocket: server.openSocket,
      }),
    );
    await settleUntil(() => mounted.container.querySelector("input") !== null);
    await enter(mounted.container.querySelector("input"), "Gran");
    await click(buttonWithText(mounted.container, "Join"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    // The membership is gone as the session ends; the site went with it into the ended note.
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    await click(buttonWithText(document.body, "OK"));
    expect(place.left).toEqual(["https://project.example"]);
    mounted.unmount();
  });

  it("sends a guest by link whose membership was kept before its join named a site to the dead ends' fallback (D781)", async () => {
    const { mounted, place } = await endedFor("hostEnded", undefined);
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    await click(buttonWithText(document.body, "OK"));
    expect(place.left).toEqual(["https://www.google.com"]);
    mounted.unmount();
  });

  it("goes on as OK does where a guest by link closes the dialog by Escape, the page under it having nowhere to go (D778 §4)", async () => {
    const { mounted, place } = await endedFor("hostEnded", undefined);
    await settleUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    await fire(document.querySelector("dialog"), new Event("cancel", { cancelable: true }));
    expect(place.left).toEqual(["https://www.google.com"]);
    expect(window.sessionStorage.getItem("orpheum.together.endedHere")).toBeNull();
    mounted.unmount();
  });

  it("keeps Join again, and no dialog, for a guest by link sent away for the host's connection (D778 §4)", async () => {
    const { mounted, place } = await endedFor("uploadFull", undefined);
    expect(buttonWithText(mounted.container, "Join again")).toBeDefined();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(place.left).toEqual([]);
    mounted.unmount();
  });
});
