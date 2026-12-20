// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { readyAheadOf, setReadyAheadPercent, tellNextChunkLoadMs } from "@orpheum/sdk/ready-ahead";
import { prerender } from "react-dom/static";
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "react";

import { resumes } from "./router.ts";
import { App, Screen } from "./app.tsx";
import { tabStorage } from "./browser-storage.ts";
import { dataCapsKey, deviceDataCaps } from "./data-cap.ts";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  ownRowNamed,
  refusal,
  servedBy,
  settleUntil,
  unreachable,
  type Answers,
  type Heard,
} from "./test-dom.tsx";
import { isFilmAndSeriesLoaded, isPlayLoaded, isSignInLoaded } from "./later-screens.tsx";
import { createPathMoves } from "./services.ts";
import { signedInMarkupAt } from "./test-app.tsx";
import { directDecision } from "./test-fixtures.ts";
import { testServices, withServices } from "./test-services.tsx";
import {
  forgetMembership,
  keepCastMembership,
  keepMembership,
  readCastMemberships,
} from "./together-storage.ts";

/**
 * What every screen asks in the background once the shell mounts, regardless of what a test
 * cares about: the alphabet rail's letters, the poll's own waits, this tab's Watch Together
 * sessions (D237, D267 §2) and the libraries the banner's Libraries menu lists. A test spreads this
 * in and adds what it is actually testing.
 */
const backgroundAnswers: Answers = {
  "GET /libraries": [200, { libraries: [] }],
  // An admin's shell asks what it knows of an update (security-update-note.tsx): none pending.
  "GET /system/update": [200, { version: "v0.3.1", checkedAt: 0 }],
  // And, on Needs attention, the failures themselves (unknown-failures.tsx): none.
  "GET /unknown-failures": [200, { at: 0, kinds: [], startId: "a start" }],
  "GET /client-settings": [
    200,
    {
      screenRefreshFirstWaitSeconds: 2,
      screenRefreshLongestWaitSeconds: 30,
      screenRefreshFailedWaitSeconds: 5,
      interestSaidEverySeconds: 30,
      shouldShowDeveloperPages: false,
    },
  ],
  "GET /me/together": [200, { sessions: [] }],
  // You's page, signing out's way (signOutByMenu), lists the person's devices.
  "GET /me/devices": [200, { devices: [] }],
};

/**
 * Signs out by the rail: You at its foot, Switch user or sign out in You's list (D755 §1), then its
 * Sign out, which asks first (D725 §2), then the question's own Sign out.
 */
async function signOutByMenu(container: HTMLElement): Promise<void> {
  await click(container.querySelector('.navigation__rail a[href="/manage"]'));
  const switchUser = (): HTMLElement | null =>
    container.querySelector<HTMLElement>('.listed-pages__row[href="/switch-user"]');
  await settleUntil(() => switchUser() !== null);
  await click(switchUser());
  // Its page's code loads lazily, and cold at each mount (switch-user-code.tsx): on a busy machine it
  // comes after the answers' quiet spell, which then finds the fallback and no Sign out (CI, 2026-12-17).
  const signOut = (): HTMLElement | undefined => {
    const main = container.querySelector<HTMLElement>("main");
    return main === null ? undefined : buttonWithText(main, "Sign out");
  };
  await settleUntil(() => signOut() !== undefined);
  await click(signOut());
  const asked = container.querySelector<HTMLElement>(
    'dialog[aria-label="Sign out of this device?"]',
  );
  await click(asked === null ? undefined : buttonWithText(asked, "Sign out"));
}

/** What the sign-in page says after signing out, when the server answers DELETE /session so. */
async function noticeAfterSigningOut(answer: Answers[string]): Promise<string | undefined> {
  const services = servedBy(
    {
      ...backgroundAnswers,
      "GET /me": [200, { id: 1, name: "owner", role: "admin", isAdmin: true }],
      "GET /home": [200, { continueWatching: [] }],
      "GET /items": [200, { items: [], nextCursor: "" }],
      "GET /needs-attention": [
        200,
        {
          rootCount: 0,
          diskCount: 0,
          waitingRootCount: 0,
          unreadCount: 0,
          matchCount: 0,
          seriesReadWronglyCount: 0,
          filmsWithoutSoundCount: 0,
          unknownFailureAlertCount: 0,
        },
      ],
      "GET /setup": [200, { isRequired: false }],
      "DELETE /session": answer,
    },
    [],
    "token",
  );
  const mounted = await mount(withServices(<App />, services));
  await signOutByMenu(mounted.container);
  const isSignedOut = services.session.token() === undefined;
  const notice = mounted.container.querySelector("output")?.textContent ?? undefined;
  mounted.unmount();
  return isSignedOut ? notice : "still signed in";
}

/**
 * The markup of the app at path, signed in, once every screen's code it shows has loaded: an
 * admin's screen, among others, loads its code as it is first shown (later-screens.tsx), "Loading…"
 * in a first render's place.
 */
async function markupAt(path: string, isSignedIn = true): Promise<string> {
  if (isSignedIn) {
    return await signedInMarkupAt(<App />, path);
  }
  const services = testServices(undefined, path);
  const { prelude } = await prerender(withServices(<App />, services));
  return await new Response(prelude).text();
}

describe("App", () => {
  it("asks to sign in until there is a session", async () => {
    // Sign in's code loads as it is first shown (later-screens.tsx): its markup once it has.
    const markup = await markupAt("/browse?library=1", false);
    expect(markup).toContain('<main class="credentials-form">');
    expect(markup).not.toContain("app-shell");
  });

  it("shows the shell and the route's screen once signed in", async () => {
    const markup = await markupAt("/about");
    expect(markup).toContain('class="app-shell ');
    expect(markup).toContain("not endorsed or certified by TMDB");
  });

  it("shows Privacy signed out as a page of its own, and signed in in the shell (trakt.md)", async () => {
    const signedOut = await markupAt("/privacy", false);
    expect(signedOut).toContain('<main class="privacy-page">');
    expect(signedOut).toContain('class="page__heading">Privacy</h1>');
    expect(signedOut).not.toContain("credentials-form");
    expect(signedOut).not.toContain("app-shell");
    const signedIn = await markupAt("/privacy");
    expect(signedIn).toContain('class="app-shell ');
    expect(signedIn).toContain('class="page__heading">Privacy</h1>');
    expect(signedIn).not.toContain("privacy-page");
  });

  it("shows the screen each address names", async () => {
    // Films and Series are gone (D722): their addresses open Home.
    expect(await markupAt("/films")).not.toContain('id="browse-heading"');
    expect(await markupAt("/series")).not.toContain('id="browse-heading"');
    // A library's page's bar needs the libraries list first (for the chooser, the sort and the view it offers),
    // so it shows Loading… here, as the System page does; library-browse.test.tsx mounts it
    // asynchronously and finds its Sort and filter once that answers.
    const browse = await markupAt("/browse");
    expect(browse).toContain("Loading…");
    const libraries = await markupAt("/libraries");
    expect(libraries).toContain('class="page__heading">Libraries</h1>');
    const files = await markupAt("/libraries/3/files");
    expect(files).toContain('class="page__heading">What the scanner saw</h1>');
    const identify = await markupAt("/identify");
    expect(identify).toContain('class="page__heading">Needs a match</h1>');
    const jobs = await markupAt("/jobs");
    expect(jobs).toContain('class="page__heading">Jobs</h1>');
    const system = await markupAt("/system");
    expect(system).toContain("Loading…");
    expect(system).not.toContain("There is nothing at this address.");
    // Network, a page of its own (D528 §1), opened at its old address too (D538 §11).
    const network = await markupAt("/remote-access");
    expect(network).toContain('class="page__heading">Network</h1>');
    // The first-time pages (D527 §3), each at its own address.
    expect(await markupAt("/welcome")).toContain("<h1>Add your videos</h1>");
    expect(await markupAt("/welcome/discovery")).toContain("<h1>Watching away from home</h1>");
  });

  it("shows a library's own page and creating one, each at an address of its own (D361)", async () => {
    for (const path of ["/libraries/3", "/libraries/new"]) {
      const markup = await markupAt(path);
      expect(markup).toContain('class="up-trail"');
      expect(markup).not.toContain("There is nothing at this address.");
    }
  });

  it("asks again what this session may do each time the page's requests move path (D297 §6)", async () => {
    const heard: Heard[] = [];
    const answers: Answers = {
      ...backgroundAnswers,
      // On the core's public name it administers nothing; on its LAN name, once moved there, it does.
      "GET /me": [
        [200, { id: 1, name: "owner", role: "admin", isAdmin: false }],
        [200, { id: 1, name: "owner", role: "admin", isAdmin: true }],
      ],
      "GET /home": [200, { continueWatching: [] }],
      "GET /items": [200, { items: [], nextCursor: "" }],
      "GET /needs-attention": [
        200,
        {
          rootCount: 1,
          diskCount: 0,
          waitingRootCount: 0,
          unreadCount: 0,
          matchCount: 0,
          seriesReadWronglyCount: 0,
          filmsWithoutSoundCount: 0,
          unknownFailureAlertCount: 0,
        },
      ],
    };
    const moves = createPathMoves();
    const services = { ...servedBy(answers, heard, "token"), pathMoves: moves };
    const mounted = await mount(withServices(<App />, services));
    const page = mounted.container;
    const hasSign = (): boolean =>
      page.querySelector(".navigation__rail .navigation__badge") !== null;
    const askedMe = (): number =>
      heard.filter((request) => request.methodAndPath === "GET /me").length;
    expect(hasSign()).toBe(false);
    const askedBefore = askedMe();
    act(() => {
      moves.moved();
    });
    await settleUntil(hasSign);
    expect(askedMe()).toBeGreaterThan(askedBefore);
    mounted.unmount();
  });

  it("keeps an admin's warning sign while what the session may do is read again after a move (the owner, 2026-10-17)", async () => {
    const answers: Answers = {
      ...backgroundAnswers,
      "GET /me": [200, { id: 1, name: "owner", role: "admin", isAdmin: true }],
      "GET /home": [200, { continueWatching: [] }],
      "GET /items": [200, { items: [], nextCursor: "" }],
      "GET /needs-attention": [
        200,
        {
          rootCount: 1,
          diskCount: 0,
          waitingRootCount: 0,
          unreadCount: 0,
          matchCount: 0,
          seriesReadWronglyCount: 0,
          filmsWithoutSoundCount: 0,
          unknownFailureAlertCount: 0,
        },
      ],
    };
    const moves = createPathMoves();
    const mounted = await mount(
      withServices(<App />, { ...servedBy(answers, [], "token"), pathMoves: moves }),
    );
    const hasSign = (): boolean =>
      mounted.container.querySelector(".navigation__rail .navigation__badge") !== null;
    expect(hasSign()).toBe(true);
    act(() => {
      moves.moved();
    });
    expect(hasSign()).toBe(true);
    mounted.unmount();
  });

  it("shows an admin a warning sign in the tray, not a reminder under the bar, and asks nothing of it for anyone else", async () => {
    const pageFor = async (
      isAdmin: boolean,
    ): Promise<{ text: string; hasSign: boolean; asked: string[] }> => {
      const heard: Heard[] = [];
      const services = servedBy(
        {
          ...backgroundAnswers,
          "GET /me": [200, { id: 1, name: "owner", role: isAdmin ? "admin" : "user", isAdmin }],
          "GET /home": [200, { continueWatching: [] }],
          "GET /items": [200, { items: [], nextCursor: "" }],
          "GET /needs-attention": [
            200,
            {
              rootCount: 1,
              diskCount: 0,
              waitingRootCount: 0,
              unreadCount: 0,
              matchCount: 0,
              seriesReadWronglyCount: 0,
              filmsWithoutSoundCount: 0,
              unknownFailureAlertCount: 0,
            },
          ],
        },
        heard,
        "token",
      );
      const mounted = await mount(withServices(<App />, services));
      const text = mounted.container.textContent;
      const hasSign =
        mounted.container.querySelector(".navigation__rail .navigation__badge") !== null;
      mounted.unmount();
      return { text, hasSign, asked: heard.map((request) => request.methodAndPath) };
    };
    // Server's sign in the navigation says it alone: the reminder under the bar said it twice (the owner, 2026-10-12).
    const admin = await pageFor(true);
    expect(admin.hasSign).toBe(true);
    expect(admin.text).not.toContain("offline since");
    const person = await pageFor(false);
    expect(person.hasSign).toBe(false);
    expect(person.asked).not.toContain("GET /needs-attention");
  });

  it("shows an admin the warning sign while films or series wait for their match, and the page leads to them (the owner, 2026-10-13)", async () => {
    const services = servedBy(
      {
        ...backgroundAnswers,
        "GET /me": [200, { id: 1, name: "owner", role: "admin", isAdmin: true }],
        "GET /home": [200, { continueWatching: [] }],
        "GET /items": [200, { items: [], nextCursor: "" }],
        "GET /needs-attention": [
          200,
          {
            rootCount: 0,
            diskCount: 0,
            waitingRootCount: 0,
            unreadCount: 0,
            matchCount: 97,
            // The page lists what the server names, by page (D538 §12).
            pages: {
              titlesToCheck: {
                isProblem: false,
                itemCount: 1,
                items: [{ kind: "needsMatch", isProblem: false, count: 97 }],
              },
            },
          },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<App />, services));
    // Server says it by its icon's sign, and opens what needs the admin (the owner, 2026-12-16).
    const server = mounted.container.querySelector('.navigation__rail a[href="/admin"]');
    expect(server?.querySelector(".navigation__badge")).not.toBeNull();
    await click(server);
    // The page's code loads later (later-screens.tsx): wait for it, not for one render.
    await settleUntil(() => !mounted.container.textContent.includes("Loading…"));
    expect(mounted.container.textContent).toContain(
      "97 films and series need you to choose their match.",
    );
    const toMatches = [...mounted.container.querySelectorAll("a")].find(
      (link) => link.textContent === "Go to Needs a match" && link.closest("main") !== null,
    );
    expect(toMatches?.getAttribute("href")).toBe("/identify");
    mounted.unmount();
  });

  it("offers the UI gallery in the menu only while the server's setting for it is on (the owner, 2026-10-17)", async () => {
    const offersGallery = async (isOn: boolean | undefined): Promise<boolean> => {
      const services = servedBy(
        {
          "GET /me/together": [200, { sessions: [] }],
          "GET /me/devices": [200, { devices: [] }],
          "GET /libraries": [200, { libraries: [] }],
          "GET /me": [200, { id: 1, name: "owner", role: "user", isAdmin: false }],
          "GET /home": [200, { continueWatching: [] }],
          "GET /items": [200, { items: [], nextCursor: "" }],
          "GET /client-settings":
            isOn === undefined
              ? unreachable
              : [
                  200,
                  {
                    screenRefreshFirstWaitSeconds: 2,
                    screenRefreshLongestWaitSeconds: 30,
                    screenRefreshFailedWaitSeconds: 5,
                    interestSaidEverySeconds: 30,
                    shouldShowDeveloperPages: isOn,
                  },
                ],
        },
        [],
        "token",
      );
      const mounted = await mount(withServices(<App />, services));
      await click(mounted.container.querySelector('.navigation__rail a[href="/manage"]'));
      expect(ownRowNamed(mounted.container, "This device")).toBeDefined();
      const hasGallery = ownRowNamed(mounted.container, "UI gallery") !== undefined;
      mounted.unmount();
      return hasGallery;
    };
    expect(await offersGallery(true)).toBe(true);
    expect(await offersGallery(false)).toBe(false);
    // Unread, the setting is off.
    expect(await offersGallery(undefined)).toBe(false);
  });

  it("takes the device's data caps the core keeps into this browser's copy, and carries the browser's over once where the core keeps none (D493)", async () => {
    const signedInOn = (dataCaps: object): Answers[string] => [
      200,
      {
        id: 1,
        name: "owner",
        role: "user",
        isAdmin: false,
        device: { id: 5, name: "Phone", soundOffsetMs: 0, dataCaps },
      },
    ];
    const served = (dataCaps: object, heard: Heard[]): ReturnType<typeof servedBy> =>
      servedBy(
        {
          ...backgroundAnswers,
          "GET /me": signedInOn(dataCaps),
          "GET /home": [200, { continueWatching: [] }],
          "GET /items": [200, { items: [], nextCursor: "" }],
          "PUT /me/devices/5": [204, null],
        },
        heard,
        "token",
      );
    const kept = await mount(withServices(<App />, served({ mobileKbps: 496 }, [])));
    await settleUntil(() => window.localStorage.getItem(dataCapsKey) !== null);
    expect(JSON.parse(window.localStorage.getItem(dataCapsKey) ?? "{}")).toEqual({ mobile: 496 });
    kept.unmount();
    window.localStorage.setItem(dataCapsKey, JSON.stringify({ unknown: 796 }));
    const heard: Heard[] = [];
    const carried = await mount(withServices(<App />, served({}, heard)));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "PUT /me/devices/5"));
    await deviceDataCaps().written();
    expect(heard.find((each) => each.methodAndPath === "PUT /me/devices/5")?.body).toEqual({
      dataCaps: { unknownKbps: 796 },
    });
    carried.unmount();
    window.localStorage.removeItem(dataCapsKey);
    deviceDataCaps().settleWithCore({}, () => Promise.resolve());
  });

  it("has every player wait by the server's margin on its next chunk's load (the owner, 2026-10-28)", async () => {
    const services = servedBy(
      {
        ...backgroundAnswers,
        "GET /client-settings": [
          200,
          {
            screenRefreshFirstWaitSeconds: 2,
            screenRefreshLongestWaitSeconds: 30,
            screenRefreshFailedWaitSeconds: 5,
            interestSaidEverySeconds: 30,
            shouldShowDeveloperPages: false,
            readyAheadOfNextChunkPercent: 300,
          },
        ],
        "GET /me": [200, { id: 1, name: "owner", role: "user", isAdmin: false }],
        "GET /home": [200, { continueWatching: [] }],
        "GET /items": [200, { items: [], nextCursor: "" }],
      },
      [],
      "token",
    );
    const video = {};
    tellNextChunkLoadMs(video, () => ({ loadMs: 1000, from: "confident" }));
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => readyAheadOf(video).aheadMs === 3000);
    expect(readyAheadOf(video).aheadMs).toBe(3000);
    mounted.unmount();
    setReadyAheadPercent(150);
  });

  it("says when an address names nothing", async () => {
    const markup = await markupAt("/nowhere");
    expect(markup).toContain("There is nothing at this address.");
  });

  it("signs out here whatever the server says, and says when the server could not be told", async () => {
    expect(await noticeAfterSigningOut([204, undefined])).toBeUndefined();
    expect(await noticeAfterSigningOut(unreachable)).toContain("the server could not be told");
    expect(await noticeAfterSigningOut(refusal(503, "migrating"))).toContain(
      "the server could not be told",
    );
  });

  it("forgets the images its worker kept as it signs out (D485)", async () => {
    const forgotten: string[] = [];
    vi.stubGlobal("caches", {
      delete: (name: string) => {
        forgotten.push(name);
        return Promise.resolve(true);
      },
    });
    try {
      expect(await noticeAfterSigningOut([204, undefined])).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(forgotten).toEqual(["orpheum-images"]);
  });

  it("forgets the credentials the tab keeps for its casts as it signs out (the owner, 2026-12-03)", async () => {
    keepCastMembership(tabStorage(), 9, { sessionId: 90, credential: "kept" });
    try {
      expect(await noticeAfterSigningOut([204, undefined])).toBeUndefined();
      expect(readCastMemberships(tabStorage()).size).toBe(0);
    } finally {
      window.sessionStorage.clear();
    }
  });

  // The owner's Fire TV, 2026-10-29: "When I sign out, it goes to the core's sign-in page for a while
  // and then switches to the discovery's sign-in page. That would be confusing for a user."
  it("signed out under a discovery's loader through a realm, draws no server's sign-in while the loader leaves", async () => {
    const services = servedBy(
      {
        ...backgroundAnswers,
        "GET /me": [200, { id: 1, name: "owner", role: "viewer", isAdmin: false }],
        "GET /home": [200, { continueWatching: [] }],
        "GET /items": [200, { items: [], nextCursor: "" }],
        "DELETE /session": [204, undefined],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<App />, { ...services, realm: "family" }));
    await signOutByMenu(mounted.container);
    await settleUntil(() => services.session.token() === undefined);
    expect(mounted.container.querySelector(".credentials-form")).toBeNull();
    expect(mounted.container.textContent).toContain("Signed out. Taking you to sign in");
    mounted.unmount();
  });

  // The owner, 2026-10-30: one place to land, the discovery's sign-in, however the household was
  // reached; a page reached by a link knows no realm, and its loader says it leaves all the same.
  it("signed out under a loader that leaves for the discovery's sign-in, draws no server's sign-in, realm or none", async () => {
    const services = servedBy(
      {
        ...backgroundAnswers,
        "GET /me": [200, { id: 1, name: "owner", role: "viewer", isAdmin: false }],
        "GET /home": [200, { continueWatching: [] }],
        "GET /items": [200, { items: [], nextCursor: "" }],
        "DELETE /session": [204, undefined],
      },
      [],
      "token",
    );
    const mounted = await mount(
      withServices(<App />, { ...services, willLeaveWhenSignedOut: true }),
    );
    await signOutByMenu(mounted.container);
    await settleUntil(() => services.session.token() === undefined);
    expect(mounted.container.querySelector(".credentials-form")).toBeNull();
    expect(mounted.container.textContent).toContain("Signed out. Taking you to sign in");
    mounted.unmount();
  });

  it("shows the bar's pill as the session's while this tab hosts one, and no sign in the tray (D722 §6, D766 §3)", async () => {
    window.sessionStorage.clear();
    const services = servedBy(
      {
        ...backgroundAnswers,
        "GET /me": [
          200,
          { id: 1, name: "owner", role: "admin", isAdmin: true, canHostWatchTogether: true },
        ],
        "GET /home": [200, { continueWatching: [] }],
        "GET /items": [200, { items: [], nextCursor: "" }],
        "GET /needs-attention": [
          200,
          {
            rootCount: 0,
            diskCount: 0,
            waitingRootCount: 0,
            unreadCount: 0,
            matchCount: 0,
            seriesReadWronglyCount: 0,
            filmsWithoutSoundCount: 0,
            unknownFailureAlertCount: 0,
          },
        ],
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            links: [],
            members: [{ id: 1, name: "owner", isHost: true }],
          },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<App />, services));
    const company = (): string | null | undefined =>
      mounted.container
        .querySelector('.now-playing .session-chip[aria-label^="Playing and watching: "]')
        ?.getAttribute("aria-label");
    expect(mounted.container.querySelector(".navigation a[href='/watch-together']")).toBeNull();
    expect(
      mounted.container.querySelector(".navigation [aria-label^='Watch Together']"),
    ).toBeNull();
    await settleUntil(() => company() !== undefined);
    // The idle bar on every page, alone.
    expect(company()).toBe("Playing and watching: On This device · Alone");
    await act(async () => {
      keepMembership(tabStorage(), "host", { sessionId: 3, credential: "host-credential" });
      await Promise.resolve();
    });
    // Nothing playing in it yet: the idle bar, its pill the session's, Together though no one has
    // joined yet (D766 §3).
    await settleUntil(() => company() === "Playing and watching: On This device · Together");
    expect(mounted.container.querySelector(".now-playing--idle")).not.toBeNull();
    await act(async () => {
      forgetMembership(tabStorage(), "host");
      await Promise.resolve();
    });
    await settleUntil(() => company() === "Playing and watching: On This device · Alone");
    mounted.unmount();
  });
});

describe("the signed-in page's start", () => {
  it("reads each row Home polls once, when the server's waits arrive after it started (W3)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /me": [200, { id: 1, name: "owner", role: "user", isAdmin: false }],
        "GET /items": [200, { items: [], nextCursor: "" }],
        "GET /home": [200, { continueWatching: [] }],
        "GET /client-settings": [
          200,
          {
            screenRefreshFirstWaitSeconds: 3,
            screenRefreshLongestWaitSeconds: 60,
            screenRefreshFailedWaitSeconds: 7,
          },
        ],
        "GET /me/together": [200, { sessions: [] }],
        "GET /libraries": [200, { libraries: [] }],
      },
      heard,
      "token",
    );
    services.navigation.go({ screen: "home" });
    const mounted = await mount(withServices(<App />, services));
    expect(heard.some((each) => each.methodAndPath === "GET /client-settings")).toBe(true);
    const rows = heard
      .filter((each) => each.methodAndPath === "GET /home" || each.methodAndPath === "GET /items")
      .map((each) => `${each.methodAndPath}${each.query ?? ""}`);
    expect(rows.length).toBe(1); // every row in one read of GET /home (D476)
    // Each row is asked for once, not again when the poller takes the server's waits.
    expect(new Set(rows).size).toBe(rows.length);
    mounted.unmount();
  });
});

// The owner, 2026-11-14, on the phone: Play's ‹ to the episode's page, then a tap there, showed a
// page full screen, as the whole page's full screen outlived the player (VQ267).
describe("full screen, a film's alone", () => {
  function pageFullScreen(): ReturnType<typeof vi.fn> {
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => document.documentElement,
    });
    const exitFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });
    return exitFullscreen;
  }

  afterEach(() => {
    Reflect.deleteProperty(document, "fullscreenElement");
    Reflect.deleteProperty(document, "exitFullscreen");
  });

  it("is left on a page with no film, and kept on a receiver's ready page between films", async () => {
    const exitFullscreen = pageFullScreen();
    const ready = await mount(
      withServices(<Screen route={{ screen: "cast-ready" }} />, testServices("token")),
    );
    expect(exitFullscreen).not.toHaveBeenCalled();
    ready.unmount();
    const title = await mount(
      withServices(<Screen route={{ screen: "title", itemId: 1 }} />, testServices("token")),
    );
    expect(exitFullscreen).toHaveBeenCalledOnce();
    title.unmount();
  });
});

describe("the code loaded ahead of its screen (the architecture audit of 2026-11-10)", () => {
  it("loads Play's code on a film's page, so Play draws at once (Playback 3)", async () => {
    const mounted = await mount(
      withServices(<Screen route={{ screen: "title", itemId: 1 }} />, testServices("token")),
    );
    expect(isPlayLoaded()).toBe(false);
    await settleUntil(isPlayLoaded);
    mounted.unmount();
  });

  it("loads Play's code on a series' page too", async () => {
    const mounted = await mount(
      withServices(
        <Screen route={{ screen: "series-page", collectionId: 1 }} />,
        testServices("token"),
      ),
    );
    expect(isPlayLoaded()).toBe(false);
    await settleUntil(isPlayLoaded);
    mounted.unmount();
  });

  // The client-server audit of 2026-11-13, finding 11: a film's page's first visit since a release
  // waited on its code before it asked for its answer.
  it("loads a film's and a series' pages' code from Home, so either asks for its answer at once", async () => {
    const mounted = await mount(
      withServices(<Screen route={{ screen: "home" }} />, testServices("token")),
    );
    expect(isFilmAndSeriesLoaded()).toBe(false);
    await settleUntil(isFilmAndSeriesLoaded);
    expect(isPlayLoaded()).toBe(false);
    mounted.unmount();
  });

  it("loads them from a library's page too", async () => {
    const mounted = await mount(
      withServices(<Screen route={{ screen: "browse", library: 1 }} />, testServices("token")),
    );
    expect(isFilmAndSeriesLoaded()).toBe(false);
    await settleUntil(isFilmAndSeriesLoaded);
    mounted.unmount();
  });

  it("loads Sign in's code on a signed-out page that shows something else first (Startup 3)", async () => {
    // Register never draws Sign in: only its code asked for ahead loads it.
    const mounted = await mount(withServices(<App />, testServices(undefined, "/register")));
    await settleUntil(isSignInLoaded);
    mounted.unmount();
  });
});

describe("a page signed in for one cast (D469 §4)", () => {
  it("shows no shell, only that it waits for the cast, asking nothing but who is signed in", async () => {
    // A guest receiver is refused every read of a person's own: the shell's, the home screen's, the
    // client settings and the person's Watch Together sessions (D465 §2). The stand-in server
    // answers none of them, and fails the test on any.
    const heard: Heard[] = [];
    const services = servedBy(
      { "GET /me": [200, { id: 1, isGuestReceiver: true }] },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<App />, services));
    const { container } = mounted;
    await settleUntil(() => container.textContent.includes("Waiting for the cast from your phone"));
    expect(container.querySelector(".app-shell")).toBeNull();
    mounted.unmount();
    expect(heard.map((each) => each.methodAndPath)).toEqual(["GET /me"]);
  });
});

// One file's bytes filed as a film and as an episode play as the title they were opened from
// (B0 question 20): the play route's title is the one its Play page asks to play.
describe("the play route's title", () => {
  it("is the title the Play page asks its playback as", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    const mounted = await mount(
      withServices(
        <Screen route={{ screen: "play", fileId: 2, itemId: 20, start: resumes }} />,
        services,
      ),
    );
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /playback"));
    const playback = heard.find((each) => each.methodAndPath === "POST /playback");
    expect(playback === undefined ? undefined : bodyField(playback, "itemId")).toBe(20);
    mounted.unmount();
  });
});
