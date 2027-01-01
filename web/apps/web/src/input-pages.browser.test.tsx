// SPDX-License-Identifier: MPL-2.0

/**
 * The app's pages walked with a remote's keys in a real browser, at a Fire TV's page in Silk (960 ×
 * 480 CSS pixels below its address bar) and a desktop's window (controller-input-2026-10-25.md
 * §6.3): the person's own pages, a page's menu, a film's and a series' pages, search, This device and sign-in, each
 * arrived at, every control on it reached by arrows, one chosen, and Back finding focus where it was.
 *
 * Here the person's own pages and a title's pages; input-pages-lists.browser.test.tsx and
 * input-pages-person.browser.test.tsx walk the rest, the answers and keys all three take in
 * test-walk.tsx (split for the browser run's time, make-check-time-2026-11-12.md §2 and §3).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { focusTargetsIn } from "./focus-engine.ts";
import { pageBesideMenuIn } from "./listed-pages-focus.ts";
import { caretOf } from "./focus-own-arrows.ts";
import { createNavigation } from "./navigation.ts";
import { fakePlace, testServices } from "./test-services.tsx";
import {
  screens,
  signedIn,
  aLibrary,
  anAdmin,
  walkAnswer,
  glassTide,
  manyLibraries,
  isScrollingWithin,
  isShownWholeIn,
  isFocusOnLinkTo,
  remoteWalk,
} from "./test-walk.tsx";
import { measuredAtRest } from "./test-at-rest.ts";
import { reachedFrom } from "./test-reach.ts";
import {
  filmDetail,
  films,
  focusedName,
  isFocusIn,
  isFocusOnFirst,
  mountAfterTheOpening,
  mountApp,
  viewer,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

const { press, pressUntil, drawn, unreachedInMain } = remoteWalk({
  expect,
  keyboard: async (keys) => {
    await userEvent.keyboard(keys);
  },
});

/** A film's page's "…", once drawn: the menu these walks open, a page's own (more-actions.tsx). */
async function itsMore(): Promise<HTMLElement> {
  await drawn("main .more-actions__button");
  const more = document.querySelector<HTMLElement>("main .more-actions__button");
  if (more === null) {
    throw new Error("the page has no …");
  }
  return more;
}

describe.each(screens)("the pages by a remote's keys, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("opens the person's own pages from the rail's You by OK, goes down their list to This device, and Back returns the way it came", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /me/devices": { devices: [] } }),
    );
    // The page opens with focus on its first poster, its arrival (ui-audit-2026-11-04.md R3).
    await expect.poll(() => isFocusOnFirst(".poster-grid .poster-card__link")).toBe(true);
    expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".navigation__rail"))).toBe(true);
    expect(await pressUntil("{ArrowDown}", () => focusedName() === "You")).toBe(true);
    // A link to the person's own pages, which opens no menu over the page (D724 §4).
    await press("{Enter}");
    await drawn(".listed-pages__list");
    expect(document.querySelector("dialog")).toBeNull();
    // Focus goes to the page chosen (the owner, 2026-12-16: "it doesn't move focus off the rail
    // like it does on the TV"): to the list where it stands alone, its first row, and where
    // Account stands beside it to Account's own arrival, from which Left reaches the list.
    await expect.poll(() => isFocusIn("main")).toBe(true);
    if (!isFocusIn(".listed-pages__list")) {
      expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".listed-pages__list"))).toBe(true);
      // Left went to the row level with the field: back up to the list's first.
      expect(await pressUntil("{ArrowUp}", () => isFocusOnFirst(".listed-pages__row"))).toBe(true);
    }
    expect(
      await pressUntil("{ArrowDown}", () => isFocusOnLinkTo("/this-device") || !isFocusIn("main")),
    ).toBe(true);
    expect(isFocusOnLinkTo("/this-device")).toBe(true);
    await press("{Enter}");
    await drawn('.page a[href*="sound-timing"]');
    // Back retraces the pages: to the list, focus on the row chosen there, then to the library's
    // page, focus on the rail's You. The list stands beside Account, You's first page, but
    // alone in a window under 500 px tall, as a phone's on its side is (layout-decision.ts's isListAlone; the owner,
    // 2026-12-16).
    await press("{Escape}");
    await expect
      .poll(() => walking?.services.navigation.route())
      .toEqual({ screen: height < 500 ? "manage" : "account" });
    await expect.poll(() => isFocusOnLinkTo("/this-device")).toBe(true);
    await press("{Escape}");
    await drawn(".poster-grid .poster-card__link");
    await expect.poll(focusedName).toBe("You");
  });

  // The owner, 2026-12-16: "if I use the arrow keys and select the avatar icon, then press left, it
  // stays on the rail and I can't press right to get off the rail". The circle is You now, whose
  // list leads to it (D755 §1).
  it("opens Devices from You's list by OK with focus on the page, and Right from the rail goes back to it", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(walkServices(signedIn));
    await expect.poll(() => isFocusOnFirst(".poster-grid .poster-card__link")).toBe(true);
    expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".navigation__rail"))).toBe(true);
    expect(await pressUntil("{ArrowDown}", () => focusedName() === "You")).toBe(true);
    await press("{Enter}");
    // Focus lands on the list as its frame is entered, a frame after the list is drawn, as on Server
    // (D755 §1, listed-pages-focus.ts menuRowIn): waited for, not pressed for. Left from the rail
    // could never reach it, so a check the moment the list was drawn failed under load (F5).
    await drawn(".listed-pages__list");
    await expect.poll(() => isFocusIn(".listed-pages__list")).toBe(true);
    expect(
      await pressUntil("{ArrowDown}", () => isFocusOnLinkTo("/devices") || !isFocusIn("main")),
    ).toBe(true);
    await press("{Enter}");
    await drawn("main h1");
    // A window's list beside the page is in main too, and its Devices row holds focus until the page's
    // arrival takes it: what Right must go back to is the page's, waited for (F24).
    await expect.poll(() => isFocusIn("main") && !isFocusIn(".listed-pages__list")).toBe(true);
    const arrived = document.activeElement;
    expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".navigation"))).toBe(true);
    expect(await pressUntil("{ArrowRight}", () => isFocusIn("main"))).toBe(true);
    expect(document.activeElement).toBe(arrived);
  });

  // The owner, 2026-12-16: "when I select server or manage or about, it doesn't move focus off the
  // rail like it does on the TV."
  // Focus lands on Server's menu, not the page beside it (D732).
  it("opens Server from the rail by OK with focus on its menu's first row, its address replaced by its first page's", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...anAdmin, "GET /needs-attention": { pages: {} } }),
    );
    await expect.poll(() => isFocusOnFirst(".poster-grid .poster-card__link")).toBe(true);
    expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".navigation__rail"))).toBe(true);
    expect(await pressUntil("{ArrowDown}", () => isFocusOnLinkTo("/admin"))).toBe(true);
    await press("{Enter}");
    await drawn(".listed-pages__list");
    await expect.poll(() => isFocusOnFirst(".listed-pages__list .listed-pages__row")).toBe(true);
  });

  it("keeps focus on Server's menu as its first page draws its line, the page's arrival, after it", async () => {
    await page.viewport(width, height);
    const system = {
      isProblem: false,
      itemCount: 1,
      items: [{ kind: "failedFiles", isProblem: false, count: 3 }],
    };
    walking = await mountAfterTheOpening(
      walkServices({ ...anAdmin, "GET /needs-attention": { pages: { diagnostics: system } } }),
    );
    await expect.poll(() => isFocusOnFirst(".poster-grid .poster-card__link")).toBe(true);
    expect(await pressUntil("{ArrowLeft}", () => isFocusIn(".navigation__rail"))).toBe(true);
    expect(await pressUntil("{ArrowDown}", () => isFocusOnLinkTo("/admin"))).toBe(true);
    await press("{Enter}");
    // A television shows the menu alone, no page beside it to draw a line.
    await drawn(".listed-pages__list");
    await expect
      .poll(() => {
        const beside = pageBesideMenuIn(document);
        return beside === undefined || beside.textContent.includes("3 files failed");
      })
      .toBe(true);
    await measuredAtRest(expect, () => ({ focused: focusedName() }));
    expect(isFocusOnFirst(".listed-pages__list .listed-pages__row")).toBe(true);
  });

  it("closes a page's open menu by Back, keeping its icon, before going anywhere", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/103": filmDetail(103, "Film 3") }, "/titles/103"),
    );
    const more = await itsMore();
    more.focus();
    await press("{Enter}");
    // Down waits for the menu: under load a Down sent with the Enter can come before it draws.
    await drawn("dialog ul");
    await press("{ArrowDown}");
    expect(isFocusIn("dialog ul")).toBe(true);
    await press("{Escape}");
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(walking.services.navigation.route()).toEqual({ screen: "title", itemId: 103 });
  });

  // The owner's Fire TV, 2026-10-28: Silk's remote Back is a step of the history, never a key; "with
  // the chooser widget I can only exit without choosing by pressing the back button, which actually
  // brings me back a page."
  it("closes a page's open menu by the browser's own Back, a history step, keeping its icon and the page", async () => {
    await page.viewport(width, height);
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    // A film's page opened from Home after the app's opening, as a pointer opens it.
    walking = await mountApp({
      ...walkServices({ ...signedIn, "GET /items/103": filmDetail(103, "Film 3") }),
      navigation,
    });
    navigation.go({ screen: "title", itemId: 103 });
    const more = await itsMore();
    more.focus();
    await press("{Enter}");
    await drawn("dialog ul");
    await press("{ArrowDown}");
    expect(isFocusIn("dialog ul")).toBe(true);
    place.history.back();
    await expect.poll(() => document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(navigation.route()).toEqual({ screen: "title", itemId: 103 });
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
  });

  it("closes a page's open menu by Left and by Right, focus on its icon, Down still moving within it", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/103": filmDetail(103, "Film 3") }, "/titles/103"),
    );
    const more = await itsMore();
    more.focus();
    for (const arrow of ["{ArrowLeft}", "{ArrowRight}"]) {
      await press("{Enter}{ArrowDown}{ArrowDown}");
      expect(isFocusIn("dialog ul"), arrow).toBe(true);
      await press(arrow);
      expect(document.querySelector("dialog"), arrow).toBeNull();
      // Focus goes back to the icon once the dialog has closed, a frame after the press.
      await expect.poll(() => document.activeElement, { message: arrow }).toBe(more);
    }
    expect(walking.services.navigation.route()).toEqual({ screen: "title", itemId: 103 });
  });

  it("reaches every control of a film's page, its own Back first", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/103": filmDetail(103, "Film 3") }, "/titles/103"),
    );
    await drawn(".title__play-link");
    expect(await unreachedInMain()).toEqual([]);
  });

  // Under the page's "…" (the owner, 2026-10-29), whose place opens its dialog in the list's place.
  it("reaches every control of an admin's film page, and of Identified incorrectly's dialog opened from its … by OK", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices(
        {
          ...signedIn,
          "GET /me": {
            ...viewer,
            role: "admin",
            isAdmin: true,
            rights: ["browse", "signOut", "administer"],
          },
          "GET /items/103": filmDetail(103, "Film 3"),
          "GET /items/103/candidates": {
            provider: "tmdb",
            candidates: [
              { providerId: "1", name: "Film 3", year: 2001 },
              { providerId: "2", name: "Film Three", year: 2002 },
            ],
          },
        },
        "/titles/103",
      ),
    );
    await drawn("main .more-actions__button");
    expect(await unreachedInMain()).toEqual([]);
    const more = document.querySelector<HTMLElement>("main .more-actions__button");
    more?.focus();
    await press("{Enter}");
    await drawn('dialog .list-box [role="button"]');
    // Mark as watched is the "…"'s first entry now (plans/info-page-revamp.md), the correction next.
    expect(focusedName()).toBe("Mark as watched");
    await press("{ArrowDown}");
    expect(focusedName()).toBe("Identified incorrectly");
    await press("{Enter}");
    await drawn('dialog[aria-label="Identified incorrectly"]');
    expect(document.querySelectorAll("dialog")).toHaveLength(1);
    expect(await pressUntil("{ArrowDown}", () => focusedName() === "Enter manually")).toBe(true);
    await press("{Enter}");
    await drawn('dialog[aria-label="Identified incorrectly"] li button');
    const inDialog = focusTargetsIn(
      document.querySelector('dialog[aria-label="Identified incorrectly"]') ?? document,
    );
    const first = inDialog[0];
    const reached = first === undefined ? new Set<Element>() : await reachedFrom(first, press);
    expect(
      inDialog.filter((control) => !reached.has(control)).map((each) => each.outerHTML),
    ).toEqual([]);
    // Back closes it, and focus is on the "…" again (D361 §3). Pressed from the dialog's first
    // control: the walk may end in its search field, where Backspace deletes and is no Back.
    first?.focus();
    expect(caretOf(document.activeElement ?? document.body)).toBeUndefined();
    await press("{Backspace}");
    await expect.poll(() => document.querySelector("dialog")).toBeNull();
    // Given back as the dialog's effects end, which may be a moment after it leaves the page.
    await expect.poll(() => document.activeElement).toBe(more);
  });

  // D367 §9: one series page, its season a view picked from its row of seasons' posters (D379),
  // which adds no step to Back.
  it("reaches every control of a series' page, and picks a season in its place", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/20": glassTide }, "/series/20"),
    );
    await drawn(".title__play-link");
    // Its order chosen under its "…", rarely used (the owner, 2026-10-29), not on the page.
    expect(document.querySelector("main select")).toBeNull();
    expect(document.querySelector("main .more-actions__button")).not.toBeNull();
    expect(await unreachedInMain()).toEqual([]);
    // From its Play: the walk above ends where its last arrow left it, which may be the rail, and
    // Down in the rail stays in it.
    document.querySelector<HTMLElement>(".title__play-link")?.focus();
    expect(await pressUntil("{ArrowDown}", () => isFocusIn(".series__seasons"))).toBe(true);
    expect(await pressUntil("{ArrowRight}", () => isFocusOnLinkTo("/series/20?season=2"))).toBe(
      true,
    );
    const behind = walking.services.navigation.behind();
    await press("{Enter}");
    await expect
      .poll(() => walking?.services.navigation.route())
      .toEqual({
        screen: "series-page",
        collectionId: 20,
        season: 2,
      });
    expect(walking.services.navigation.behind()).toEqual(behind);
    await expect.poll(() => document.querySelector("main h2")?.textContent).toBe("Season 2");
  });

  // The owner on a Fire TV, 2026-10-28: "Left/right didn't close it", focus on the Close. The rail's
  // Libraries opens the list beside the rail (D722 §5), which closes at Left from a row's link,
  // towards the rail; a row has no menu, the list changing nothing (the owner, 2026-12-15). It
  // scrolls within its height (the owner, 2026-10-28).
  it("closes the rail's list of libraries by Left from its first row, focus on its button, its rows scrolling within its height", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices(manyLibraries, "/"));
    await drawn('.navigation__rail [role="button"]');
    const icon = [
      ...document.querySelectorAll<HTMLElement>('.navigation__rail [role="button"]'),
    ].find((button) => button.textContent === "Libraries");
    const list = (): HTMLElement | null =>
      document.querySelector<HTMLElement>(".libraries-list:not([hidden])");
    icon?.focus();
    await press("{Enter}");
    await drawn(".libraries-list:not([hidden]) a");
    await expect.poll(() => isFocusOnLinkTo("/browse?library=1")).toBe(true);
    expect(list()).not.toBeNull();
    await press("{ArrowLeft}");
    await expect.poll(list).toBeNull();
    await expect.poll(() => document.activeElement).toBe(icon);
    // Its rows, more than the screen holds, scroll within it; Down reaches the last, Library 16,
    // shown whole within the list.
    await press("{Enter}");
    await drawn(".libraries-list:not([hidden]) a");
    expect(isScrollingWithin(list())).toBe(true);
    expect(await pressUntil("{ArrowDown}", () => isFocusOnLinkTo("/browse?library=16"), 24)).toBe(
      true,
    );
    expect(isShownWholeIn(document.activeElement, list())).toBe(true);
    expect(walking.services.navigation.route()).toEqual({ screen: "home" });
  });

  // The plan's first wave, item 5 (the owner, 2026-11-04, "Agreed: (a)"): Up from any poster of a
  // full first row, nothing in the page straight above it, reaches the list's tools before the bar.
  it.each(["/browse?library=1"])(
    "goes Up from every poster of a full first row on %s to its tools, its Sort and filter among them",
    async (path) => {
      await page.viewport(width, height);
      walking = await mountAfterTheOpening(
        walkServices({ ...aLibrary, "GET /items": { items: films(12), nextCursor: "" } }, path),
      );
      await drawn("main .list-criteria__button");
      await expect.poll(() => isFocusOnFirst(".poster-grid .poster-card__link")).toBe(true);
      const posters = [
        ...document.querySelectorAll<HTMLElement>(".poster-grid .poster-card__link"),
      ];
      const topOf = (element: Element | undefined): number | undefined =>
        element?.getBoundingClientRect().top;
      const firstRow = posters.filter((each) => topOf(each) === topOf(posters[0]));
      expect(firstRow.length).toBeLessThan(posters.length);
      for (const poster of firstRow) {
        poster.focus();
        await press("{ArrowUp}");
        expect(isFocusIn("main .browse__bar"), poster.textContent).toBe(true);
      }
      // The Sort and filter, at the tools' right end, is one arrow along them.
      expect(await pressUntil("{ArrowRight}", () => isFocusIn(".list-criteria__button"))).toBe(
        true,
      );
    },
  );

  // The owner, 2026-11-30: Overview's line of files that failed leads to the list, and
  // opening it is looking at it (D583), so Back returns to a page without the line that had focus.
  it("lands on Overview's arrival by Back from Files that failed, its line gone", async () => {
    await page.viewport(width, height);
    const pageOf = (kind: string, extra: object): object => ({
      isProblem: false,
      itemCount: 1,
      items: [{ kind, isProblem: false, ...extra }],
    });
    const update = pageOf("updateAvailable", { version: "v0.4.0" });
    const answers: Record<string, unknown> = {
      ...anAdmin,
      "GET /needs-attention": {
        pages: { librarySetup: pageOf("failedFiles", { count: 3 }), update },
      },
      "GET /failed-files": {
        files: [
          {
            fileId: 7,
            path: "/m/a.mkv",
            what: "play",
            kind: "",
            error: "no frame",
            version: "",
            firstFailedAtMs: 0,
            lastFailedAtMs: 0,
            count: 1,
            isUnseen: true,
            report: "File 7: play failed",
          },
        ],
      },
      "PUT /failed-files/last-look": { lastLookAtMs: 1 },
    };
    let isLookedAt = false;
    let readsAfterTheLook = 0;
    // The walk's server, which once the list is looked at no longer counts its files.
    const services = testServices("token", "/overview", async (request) => {
      await Promise.resolve();
      const { pathname } = new URL(request.url);
      if (request.method === "PUT" && pathname.endsWith("/last-look")) {
        isLookedAt = true;
        answers["GET /needs-attention"] = { pages: { update } };
      } else if (isLookedAt && pathname.endsWith("/needs-attention")) {
        readsAfterTheLook += 1;
      }
      const answer = walkAnswer(answers, request);
      return answer === undefined
        ? Response.json({ error: { code: "notFound", message: "none" } }, { status: 404 })
        : Response.json(answer.body, { status: 200 });
    });
    walking = await mountAfterTheOpening(services);
    const line = "3 files failed since you last looked.";
    // The page opens on its first line, its arrival.
    await expect.poll(focusedName).toBe(line);
    await press("{Enter}");
    await drawn(".failed-files > li");
    // The list was looked at, and what needs the admin read again without its line.
    await expect.poll(() => readsAfterTheLook).toBeGreaterThan(0);
    await press("{Escape}");
    await expect.poll(focusedName).toBe("v0.4.0 is available.");
    expect(services.navigation.route()).toEqual({ screen: "overview" });
  });
});
