// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { createNavigation } from "./navigation.ts";
import {
  buttonWithText,
  leaveAsAGuest,
  click,
  enter,
  mount,
  openTheSessionSheet,
  politeNotices,
  servedBy,
  settleUntil,
  submit,
  type Answers,
  type Heard,
} from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, type FakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";

const joined = {
  sessionId: 1,
  memberId: 2,
  membershipCredential: "viewer-credential",
  locator: "viewer-locator",
};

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

/** The viewer's page at address, served by answers and a fake Watch Together server. */
function viewerServices(
  address: string,
  answers: Answers,
  token?: string,
): {
  services: ReturnType<typeof servedBy>;
  heard: Heard[];
  server: FakeTogetherServer;
  place: ReturnType<typeof fakePlace>;
} {
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const place = fakePlace(address);
  return {
    services: {
      ...servedBy({ ...iceOfSessionOne, ...answers }, heard, token),
      navigation: createNavigation(place),
      openTogetherSocket: server.openSocket,
    },
    heard,
    server,
    place,
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a Watch Together viewer's page (D246 §3, §6)", () => {
  it("comes back as the same member by the link it joined by, after the page was closed (D267 §1)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({
        sessionId: 1,
        credential: "viewer-credential",
        link: "89abcdefghjkmnpqrstvwxyz01234",
      }),
    );
    const { services, heard, server } = viewerServices("/t#89abcdefghjkmnpqrstvwxyz01234", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    expect(server.heard[0]).toMatchObject({ type: "hello", credential: "viewer-credential" });
    expect(heard).toEqual([]); // no check and no join: the spent link is not asked of (D780 §2)
    expect(services.navigation.fragment()).toBe("");
    mounted.unmount();
  });

  it("has back, signed in, the session its person joined on another device (D267 §2)", async () => {
    const { services, server } = viewerServices(
      "/together",
      {
        "GET /me/together": [
          200,
          {
            sessions: [
              {
                sessionId: 1,
                memberId: 2,
                isHost: false,
                membershipCredential: "phone-credential",
              },
            ],
          },
        ],
      },
      "signed-in-token",
    );
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await server.accept();
    expect(server.heard[0]).toMatchObject({ type: "hello", credential: "phone-credential" });
    mounted.unmount();
  });

  it("leaves, and says so, forgetting the membership", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, heard, server } = viewerServices("/together", {
      "POST /together/leave": [204, undefined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    // The bar's session sheet, opened by its pill, offers Leave once the session is connected: a
    // guest's Leave is its (D752 §4).
    await server.accept();
    await server.say(welcome);
    await openTheSessionSheet();
    const pressedAt = heard.length;
    await leaveAsAGuest(buttonWithText(document.body, "Leave"));
    expect(heard.slice(pressedAt).map((each) => each.methodAndPath)).toEqual([
      "POST /together/leave",
    ]);
    expect(mounted.container.textContent).toContain("You left the session.");
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBeNull();
    mounted.unmount();
  });

  it("tells a viewer the host ended the session", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "hostEnded" });
    expect(mounted.container.textContent).toContain("The host ended the session.");
    // The pop-up's code loads as it is first shown (together-ended-code.tsx): unmounted before it
    // has, it finishes outside act, and under load as the file's worker closes (flake F1).
    await settleUntil(() => mounted.container.querySelector("dialog") !== null);
    mounted.unmount();
  });

  // The playback batch's board 38: a guest by link alone has no library to keep watching from.
  // D778 §4: its one button is OK, which leaves for where every dead end goes (play-group-over.test.tsx).
  it("tells a guest by link who ended the session, offering OK alone, over the page that it is over", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "hostEnded" });
    // Its code loads as it is first shown (together-ended-code.tsx).
    await settleUntil(() => mounted.container.querySelector("dialog") !== null);
    const dialog = mounted.container.querySelector('dialog[role="alertdialog"]');
    expect(dialog?.querySelector("h2")?.textContent).toBe("Karl ended the session");
    expect(buttonWithText(mounted.container, "Keep watching on your own")).toBeUndefined();
    expect(buttonWithText(mounted.container, "Close")).toBeUndefined();
    expect(dialog?.querySelectorAll("button")).toHaveLength(1);
    expect(buttonWithText(mounted.container, "OK")).toBeDefined();
    expect(mounted.container.textContent).toContain("The host ended the session.");
    mounted.unmount();
  });

  it("tells a viewer the server closed a session idle for hours (D346)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "idle" });
    expect(mounted.container.textContent).toContain(
      "The session was closed because nothing had happened in it for hours.",
    );
    // As the host's ending: the pop-up's code is waited for before the page goes.
    await settleUntil(() => mounted.container.querySelector("dialog") !== null);
    mounted.unmount();
  });

  it("tells a viewer sent away for the host's connection why, keeps them a member, and lets them back in", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server } = viewerServices("/together", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "uploadFull" });
    expect(mounted.container.textContent).toContain(
      "The host's connection can't carry everyone right now.",
    );
    expect(window.localStorage.getItem("orpheum.together.viewer")).not.toBeNull();
    await click(buttonWithText(mounted.container, "Join again"));
    expect(mounted.container.textContent).not.toContain("can't carry everyone");
    await server.accept();
    await server.say(welcome);
    await openTheSessionSheet();
    expect(buttonWithText(document.body, "Leave")).toBeDefined();
    mounted.unmount();
  });

  it("joins by a new link pasted into a tab still on the page, which does not load again", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const { services, server, heard, place } = viewerServices("/together", {
      "POST /together/join/check": [204, undefined],
      "POST /together/join": [200, { ...joined, sessionId: 2, membershipCredential: "second" }],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({ type: "ended", reason: "hostEnded" });
    // Only the part after # changed: the browser says so, and the page stays.
    await act(async () => {
      place.back("/t#56789abcdefghjkmnpqrstvwxyz01");
      await Promise.resolve();
    });
    const join = buttonWithText(mounted.container, "Join");
    expect(join?.matches(":disabled")).toBe(false);
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    expect(heard).toEqual([
      // The voice's relay servers, as the page's one connection was welcomed.
      { methodAndPath: "GET /together/1/ice", body: undefined },
      {
        methodAndPath: "POST /together/join/check",
        body: { secret: "56789abcdefghjkmnpqrstvwxyz01" },
      },
      {
        methodAndPath: "POST /together/join",
        body: { secret: "56789abcdefghjkmnpqrstvwxyz01", name: "Gran" },
      },
    ]);
    mounted.unmount();
  });

  it("asks someone signed in here no name, and joins them by their account's (the owner, 2026-12-04)", async () => {
    const { services, heard } = viewerServices(
      "/t#89abcdefghjkmnpqrstvwxyz01234",
      {
        "POST /together/join/check": [204, undefined],
        "GET /me/together": [200, { sessions: [] }],
        "GET /me": [
          200,
          {
            id: 4,
            name: "Partner",
            isAdmin: false,
            rights: ["browse", "signOut"],
            canHostWatchTogether: false,
          },
        ],
        "POST /together/join": [200, joined],
      },
      "partner-token",
    );
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.textContent).toContain("You'll join as Partner");
    await submit(mounted.container.querySelector("form"));
    expect(heard.find((h) => h.methodAndPath === "POST /together/join")?.body).toEqual({
      secret: "89abcdefghjkmnpqrstvwxyz01234",
      name: "Partner",
    });
    mounted.unmount();
  });

  it("shows no field while who is signed in is read, its Join busy, then says who they join as", async () => {
    const { services } = viewerServices(
      "/t#89abcdefghjkmnpqrstvwxyz01234",
      {
        "POST /together/join/check": [204, undefined],
        "GET /me": [
          200,
          {
            id: 4,
            name: "Partner",
            isAdmin: false,
            rights: ["browse", "signOut"],
            canHostWatchTogether: false,
          },
        ],
      },
      "partner-token",
    );
    let answerMe = (): void => undefined;
    const meAnswered = new Promise<void>((resolve) => {
      answerMe = resolve;
    });
    services.api.use({
      async onRequest({ request }) {
        if (new URL(request.url).pathname.endsWith("/me")) {
          await meAnswered;
        }
        return undefined;
      },
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(buttonWithText(mounted.container, "Join")?.getAttribute("aria-busy")).toBe("true");
    answerMe();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.textContent).toContain("You'll join as Partner");
    mounted.unmount();
  });

  it("asks no one not signed in who they are, and leaves the name empty", async () => {
    const { services, heard } = viewerServices("/t#89abcdefghjkmnpqrstvwxyz01234", {
      "POST /together/join/check": [204, undefined],
    });
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    expect(mounted.container.querySelector("input")?.value).toBe("");
    expect(heard.map((h) => h.methodAndPath)).not.toContain("GET /me");
    mounted.unmount();
  });

  it("with no link in the address and no session, says so and offers nothing to fill in", async () => {
    const { services } = viewerServices("/together", {});
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    expect(mounted.container.textContent).toContain("This address has no invitation in it.");
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.querySelector("button")).toBeNull();
    mounted.unmount();
  });

  it("tells a browser that cannot keep in step to update, before anyone joins (D250 §7)", async () => {
    const { services, heard } = viewerServices("/t#89abcdefghjkmnpqrstvwxyz01234", {});
    const mounted = await mount(
      withServices(<GuestsWayIn frame={linkGuestsFrame} />, {
        ...services,
        canFollowAGroup: () => false,
      }),
    );
    // Told as the page opens, not the failure of anything done: politely, in the yellow.
    expect(politeNotices(mounted.container).join(" ")).toContain("update to iOS 17.1 or later");
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.querySelector("button")).toBeNull();
    expect(heard).toEqual([]);
    mounted.unmount();
  });

  it("is a page of its own for someone not signed in: no sign-in, no menu", async () => {
    const { services } = viewerServices("/t#89abcdefghjkmnpqrstvwxyz01234", {
      "POST /together/join/check": [204, undefined],
    });
    const mounted = await mount(withServices(<App />, services));
    expect(mounted.container.textContent).toContain("Join");
    expect(mounted.container.querySelector("nav")).toBeNull();
    expect(mounted.container.textContent).not.toContain("Sign in");
    mounted.unmount();
  });
});
