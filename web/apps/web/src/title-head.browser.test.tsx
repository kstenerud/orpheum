// SPDX-License-Identifier: MPL-2.0

/**
 * A title's first screen, the title template (title-head.tsx; ui-audit-2026-11-04.md §3, R8), in a
 * real browser as the app lays it out: its main action, the page's arrival, is on the first screen
 * of a laptop's window and a phone's, whatever the length of what it is about, and that is clamped
 * with More.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  filmDetail,
  focusedName,
  isDrawn,
  isFocusIn,
  mountAfterTheOpening,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";
import { backdropOpacityProperty } from "./backdrop-dimming.ts";
import { routeHref } from "./router.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { Synopsis } from "./title-head.tsx";

/** A synopsis long enough to run past its clamp on any screen. */
const longOverview = Array.from(
  { length: 24 },
  (_, index) => `In part ${String(index + 1)} the crew plans one more job across the city.`,
).join(" ");

const signedIn: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": { continueWatching: [] },
};

/** A film with a tagline, a long synopsis and a cast, all of which once sat above its Play. */
const film = {
  ...filmDetail(103, "Metropolis"),
  tagline: "A Los Angeles crime saga",
  overview: longOverview,
  credits: {
    cast: Array.from({ length: 8 }, (_, index) => ({
      personId: index + 1,
      name: `Actor ${String(index + 1)}`,
      character: `Role ${String(index + 1)}`,
    })),
    directors: null,
    writers: null,
  },
};

/** An episode of a series, its place above its name. */
const episode = {
  ...filmDetail(230, "Low Water"),
  kind: "episode",
  overview: longOverview,
  extras: null,
  episode: { seriesId: 21, seriesName: "Glass Tide", seasonNumber: 2, episodeNumber: 3 },
};

/** A series, partway through its next episode, with a long synopsis and a backdrop. */
const series = {
  id: 20,
  kind: "series",
  name: "Glass Tide",
  libraryId: 1,
  year: 2019,
  overview: longOverview,
  art: { posterSha256: "p20", backdropSha256: "b20" },
  orderings: [{ name: "aired", kind: "aired", episodeCount: 4 }],
  seasons: [
    { seasonNumber: 1, episodeCount: 2 },
    { seasonNumber: 2, episodeCount: 2 },
  ],
  nextUp: {
    itemId: 302,
    name: "Low Water",
    groupNumber: 1,
    numberInGroup: 2,
    fileId: 3020,
    isPartway: true,
  },
};

/** A laptop's window, and a phone's, held upright. */
const screens = [
  { name: "a laptop", width: 1366, height: 768 },
  { name: "a phone", width: 390, height: 700 },
] as const;

/** The page's main action, the first of the actions after what comes before it (a Previous). */
function mainAction(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".title-head__main > :first-child");
}

describe.each(screens)("a title's first screen, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it.each([
    { kind: "film", path: "/titles/103", answers: { "GET /items/103": film } },
    { kind: "episode", path: "/titles/230", answers: { "GET /items/230": episode } },
  ])("has a $kind's Play within the window, focused as it opens", async ({ path, answers }) => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(walkServices({ ...signedIn, ...answers }, path));
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    expect(focusedName()).toBe("Play");
    const top = mainAction()?.getBoundingClientRect().top ?? Infinity;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(window.innerHeight);
  });

  it("has a series' Next up Play within the window, focused as it opens (D743 §4)", async () => {
    await page.viewport(width, height);
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/20": series }, "/series/20"),
    );
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    expect(focusedName()).toBe("Play S1E2");
    const top = mainAction()?.getBoundingClientRect().top ?? Infinity;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(window.innerHeight);
  });

  // A film's is whole under its picture (plans/info-page-revamp.md); a series' is still clamped.
  it("clamps what a series is about, and More shows the rest, Less hides it again", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices({ ...signedIn, "GET /items/20": series }, "/series/20"));
    await expect.poll(() => isDrawn(".title-head__more")).toBe(true);
    const synopsis = document.querySelector<HTMLElement>("#title-synopsis");
    const more = document.querySelector<HTMLButtonElement>(".title-head__more");
    const clamped = synopsis?.clientHeight ?? 0;
    expect(synopsis?.scrollHeight).toBeGreaterThan(clamped);
    expect(more?.textContent).toBe("More");
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    if (more !== null) {
      await userEvent.click(more);
    }
    await expect.poll(() => synopsis?.clientHeight ?? 0).toBeGreaterThan(clamped);
    expect(more?.textContent).toBe("Less");
    expect(more?.getAttribute("aria-expanded")).toBe("true");
  });
});

/** The actions row's buttons, as drawn, in its order. */
function actionsRow(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      ".title-head__actions :is(button, a, [role='button'])",
    ),
  ];
}

describe("an episode's actions row on a phone (D799)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("holds Previous, Play, Next and the … on one line, the … drawn bare as they are, the first icon under the line above", async () => {
    await page.viewport(390, 844);
    const timed = { ...episode, runtimeMs: 2_700_000 };
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/230": timed }, "/titles/230"),
    );
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    const row = actionsRow();
    expect(row.map((each) => each.getAttribute("aria-label"))).toEqual([
      "Previous episode",
      "Play",
      "Next episode",
      "More actions",
    ]);
    const tops = row.map((each) => Math.round(each.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    const more = row[3];
    expect(more === undefined ? "" : getComputedStyle(more).borderTopStyle).toBe("none");
    expect(more === undefined ? "" : getComputedStyle(more).backgroundColor).toBe(
      "rgba(0, 0, 0, 0)",
    );
    // The line's words, not its box, which reaches under the poster floated beside it on a phone.
    const words = document.createRange();
    words.selectNodeContents(document.querySelector(".title-head__progress") ?? document.body);
    const line = words.getBoundingClientRect().left;
    const firstIcon = row[0]?.querySelector("svg")?.getBoundingClientRect().left;
    expect(Math.abs((firstIcon ?? Infinity) - line)).toBeLessThanOrEqual(1);
  });
});

describe("a title's actions row, by a remote", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  // D418 §7: a title with nothing to play arrives on its "…", so an OK opens a menu and never
  // changes anything, rather than on Mark as watched, then the row's first.
  it("arrives on the … of a film that cannot be played now, not on Mark as watched", async () => {
    await page.viewport(1280, 800);
    const away = { ...film, id: 104, unavailable: { reason: "nodeAway", nodeName: "devnas" } };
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
          "GET /items/104": away,
        },
        "/titles/104",
      ),
    );
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    expect(focusedName()).toBe("More actions");
    expect(document.querySelector(".title-head__actions .title__play-link")).toBeNull();
    // Mark as watched is the "…"'s, no longer loose in the row (plans/info-page-revamp.md).
    expect(document.querySelector(".title-head__actions .watched-marking")).toBeNull();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.body.textContent).toContain("Mark as watched");
  });

  // A person's film has its "…" now, for Mark as watched (plans/info-page-revamp.md); an extra has none.
  it("arrives on the words saying why a person's extra cannot play, where it has no …, and OK there changes nothing (D420)", async () => {
    await page.viewport(1280, 800);
    const away = {
      ...film,
      id: 105,
      kind: "extra",
      overview: "A short one.",
      extras: null,
      filmOfExtra: { id: 103, name: "Metropolis" },
      unavailable: { reason: "nodeAway", nodeName: "devnas" },
    };
    const heard: string[] = [];
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/105": away }, "/titles/105", heard),
    );
    await expect.poll(() => document.activeElement?.className ?? "").toContain("title-head__notes");
    expect(document.querySelector(".title-head__overflow button")).toBeNull();
    // A viewer's words: plain, naming no machine (R70).
    expect(document.activeElement?.textContent).toContain("This cannot be played now.");
    expect(document.activeElement?.textContent).not.toContain("devnas");
    const asked = heard.length;
    await userEvent.keyboard("{Enter}");
    expect(routeHref(walking.services.navigation.route())).toBe("/titles/105");
    expect(heard.slice(asked).filter((request) => !request.startsWith("GET "))).toEqual([]);
    // Down leaves the words for what is below them: its cast's first eight (R70).
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(".credits")).toBe(true);
  });

  it("arrives on the … of a series with nothing next, not on Mark as watched", async () => {
    await page.viewport(1280, 800);
    const watchedThrough = {
      ...series,
      id: 22,
      nextUp: undefined,
      orderings: [
        { name: "aired", kind: "aired", episodeCount: 4 },
        { name: "tmdb:dvd", kind: "dvd", label: "DVD Order", listedCount: 4, episodeCount: 4 },
      ],
    };
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/22": watchedThrough }, "/series/22"),
    );
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    expect(focusedName()).toBe("More actions");
    expect(document.querySelector(".title-head__actions .title__play-link")).toBeNull();
  });

  // The actions row is a row (title-head.tsx): Right at its end stays, as at a poster row's end
  // (Q3), rather than falling off its line to the season's Mark as watched half a screen down.
  it("keeps Right at the end of a series' actions row in the row", async () => {
    await page.viewport(960, 480);
    const twoOrders = {
      ...series,
      id: 23,
      orderings: [
        { name: "aired", kind: "aired", episodeCount: 4 },
        { name: "tmdb:dvd", kind: "dvd", label: "DVD Order", listedCount: 4, episodeCount: 4 },
      ],
    };
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /items/23": twoOrders }, "/series/23"),
    );
    await expect.poll(() => isDrawn(".series__season-head button")).toBe(true);
    const more = document.querySelector<HTMLElement>(".title-head__actions .more-actions__button");
    more?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(more);
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedName()).toBe("Mark all of Glass Tide as watched");
    expect(isFocusIn(".title-head__actions")).toBe(true);
  });

  // plans/info-page-revamp.md: an episode's Next episode goes to its page, no longer playing it.
  it("goes to the next episode's page from an episode's Next episode", async () => {
    await page.viewport(1280, 800);
    walking = await mountApp(
      walkServices(
        {
          ...signedIn,
          // Its next as its own read carries it (D477 §2).
          "GET /items/230": {
            ...episode,
            upNext: {
              ordering: "aired",
              episode: {
                fileId: 2310,
                itemId: 231,
                groupNumber: 2,
                numberInGroup: 4,
                isPartway: false,
              },
            },
          },
        },
        "/titles/230",
      ),
    );
    const next = (): HTMLElement | null =>
      document.querySelector<HTMLElement>(
        '.title-head__actions :is(button, [role=button])[aria-label="Next episode"]',
      );
    await expect.poll(() => next() !== null).toBe(true);
    next()?.focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => walking?.services.navigation.route())
      .toMatchObject({ screen: "title", itemId: 231 });
  });
});

describe("a title's genres, by a remote", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  // b2.md Phase A: each genre is a link, on the facts' line after its year, under the poster (D795,
  // D797); a remote moves along them by Left and Right and follows one by OK to its library's page
  // filtered by it.
  it("reaches a film's genres by Down from Play, and OK opens its library's page filtered by one", async () => {
    await page.viewport(1280, 800);
    const genred = {
      ...film,
      id: 106,
      // The library listing it, whose page a genre opens filtered (D722).
      libraries: [{ id: 1, name: "Films" }],
      genres: [
        { id: 80, name: "Crime" },
        { id: 18, name: "Drama" },
      ],
    };
    walking = await mountAfterTheOpening(
      walkServices({ ...signedIn, "GET /items/106": genred }, "/titles/106"),
    );
    await expect.poll(() => isFocusIn(".title-head__actions")).toBe(true);
    expect(focusedName()).toBe("Play");
    // Under the poster (D797), below Play and nearer it than the words under both.
    await userEvent.keyboard("{ArrowDown}");
    expect(focusedName()).toBe("Drama");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedName()).toBe("Crime");
    await userEvent.keyboard("{ArrowRight}");
    expect(focusedName()).toBe("Drama");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => walking?.services.navigation.route())
      .toEqual({ screen: "browse", library: 1, genre: 18 });
  });
});

describe("a title's facts under its poster", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  // The owner, 2026-12-22: "The year + genres list should be under the poster rather than beside it
  // on the info page" (D797): the line starts at the poster's start, below its foot, on a phone too.
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    it(`stands the year and the genres under the poster, at ${String(width)}×${String(height)}`, async () => {
      await page.viewport(width, height);
      const genred = {
        ...film,
        id: 107,
        libraries: [{ id: 1, name: "Films" }],
        genres: [
          { id: 80, name: "Crime" },
          { id: 18, name: "Drama" },
        ],
      };
      walking = await mountApp(
        walkServices({ ...signedIn, "GET /items/107": genred }, "/titles/107"),
      );
      await expect.poll(() => document.querySelector(".title-head__genres a")).not.toBeNull();
      const poster = document
        .querySelector<HTMLElement>(".title__picture")!
        .getBoundingClientRect();
      const facts = document
        .querySelector<HTMLElement>(".title-head__facts")!
        .getBoundingClientRect();
      expect(facts.top).toBeGreaterThanOrEqual(poster.bottom);
      expect(facts.left).toBeCloseTo(poster.left, 0);
      expect(facts.right).toBeLessThanOrEqual(poster.right + 1);
    });
  }
});

describe("a title's cast list under its backdrop", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  // The owner, 2026-11-05: "The top two rows cannot be clicked at all, and the third becomes
  // clickable only halfway down." The backdrop, taller than the head it sits behind, was drawn over
  // the cast that follows the head, and took its clicks.
  it("takes a click at the centre of every entry, the backdrop never over one", async () => {
    await page.viewport(1366, 768);
    const crowded = {
      ...film,
      art: { posterSha256: "p103", backdropSha256: "b103" },
      credits: {
        ...film.credits,
        cast: Array.from({ length: 40 }, (_, index) => ({
          personId: index + 1,
          name: `Actor ${String(index + 1)}`,
          character: `Role ${String(index + 1)}`,
        })),
      },
    };
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /items/103": crowded }, "/titles/103"),
    );
    // The page shows the cast's first eight (R70), once its fold is opened (D791).
    await expect.poll(() => document.querySelector(".credits summary")).not.toBeNull();
    document.querySelector<HTMLElement>(".credits summary")?.click();
    await expect.poll(() => document.querySelectorAll(".credit").length).toBe(8);
    const entries = [...document.querySelectorAll<HTMLElement>(".credit")];
    const covered = entries
      .filter((entry) => {
        entry.scrollIntoView({ block: "center" });
        const box = entry.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return hit === null || !entry.contains(hit);
      })
      .map((entry) => entry.textContent);
    expect(covered).toEqual([]);
  });
});

// The late-redraws audit, 2026-11-28: More was measured after the first paint, as the synopsis was
// observed, and came a frame late, pushing down the credits, versions and extras under it.
describe("a synopsis's More, in its first frame", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("is there as the synopsis is first drawn where the text runs past the clamp, and not where it fits", async () => {
    mounted = await mount(
      <div style={{ width: "400px" }}>
        <Synopsis text={longOverview} />
        <Synopsis text="A short one." />
      </div>,
    );
    // Read at once, as the page was first committed, before the browser has drawn a frame or
    // reported a size: what the first frame paints.
    const synopses = [...mounted.container.querySelectorAll(".title-head__synopsis")];
    expect(synopses.map((each) => each.querySelector(".title-head__more") !== null)).toEqual([
      true,
      false,
    ]);
  });
});

// The owner, 2026-12-10: an overview's line breaks were run together into one paragraph.
describe("an overview's line breaks", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("are drawn as breaks, in a synopsis and in an overview shown whole", async () => {
    mounted = await mount(
      <div style={{ width: "400px" }}>
        <Synopsis text="One." />
        <Synopsis text={"One.\nTwo."} />
        <div className="title-head__about">
          <p>One.</p>
          <p>{"One.\nTwo."}</p>
        </div>
      </div>,
    );
    const heights = [
      ...mounted.container.querySelectorAll(".title-head__synopsis > p, .title-head__about > p"),
    ].map((each) => each.getBoundingClientRect().height);
    expect(heights).toHaveLength(4);
    expect(heights[1]).toBeGreaterThan((heights[0] ?? 0) * 1.5);
    expect(heights[3]).toBeGreaterThan((heights[2] ?? 0) * 1.5);
  });
});

describe("a title's backdrop, dimmed as far as its picture needs (backdrop-dimming.ts)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("takes the opacity its dimming gives it, and the stylesheet's 0.4 without one", async () => {
    mounted = await mount(
      <div className="title-head">
        <img className="title-head__backdrop" alt="" />
      </div>,
    );
    const backdrop = mounted.container.querySelector<HTMLElement>(".title-head__backdrop");
    expect(backdrop).not.toBeNull();
    expect(getComputedStyle(backdrop ?? document.body).opacity).toBe("0.4");
    backdrop?.style.setProperty(backdropOpacityProperty, "0.2");
    expect(getComputedStyle(backdrop ?? document.body).opacity).toBe("0.2");
  });
});

/** A length a token names, in pixels, as the page's root lays it out. */
function tokenPx(name: string): number {
  const probe = document.createElement("div");
  probe.style.inlineSize = `var(${name})`;
  document.body.append(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return px;
}

// The information page's first build (plans/info-page-revamp.md §2, §5): what a person sees of its
// picture's watched check, its synopsis, its fold and its Play, as title.css and title-head.css lay
// them out.
describe("a title page's picture, synopsis, fold and Play", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  /** The page of film 103, watched, with a poster and a long synopsis, on a laptop's window. */
  async function watchedFilmPage(): Promise<void> {
    await page.viewport(1366, 768);
    const watched = { ...film, isWatched: true, art: { posterSha256: "p103" } };
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /items/103": watched }, "/titles/103"),
    );
    await expect.poll(() => document.querySelector(".title__play-link") !== null).toBe(true);
  }

  it("draws the watched check inside its picture, in the picture's top end corner", async () => {
    await watchedFilmPage();
    const picture = document.querySelector<HTMLElement>(".title__picture");
    const mark = document.querySelector<HTMLElement>(".title__picture > .watched-row-mark");
    expect(mark).not.toBeNull();
    const frame = picture?.getBoundingClientRect() ?? new DOMRect();
    const check = mark?.getBoundingClientRect() ?? new DOMRect();
    expect(frame.width).toBeGreaterThan(check.width);
    expect(check.top).toBeGreaterThanOrEqual(frame.top);
    expect(check.bottom).toBeLessThanOrEqual(frame.bottom);
    expect(check.left).toBeGreaterThanOrEqual(frame.left);
    expect(check.right).toBeLessThanOrEqual(frame.right);
    // Its corner, the top's end, by the room the page keeps between small things (--space-2).
    const inset = tokenPx("--space-2");
    expect(check.top - frame.top).toBeCloseTo(inset, 0);
    expect(frame.right - check.right).toBeCloseTo(inset, 0);
  });

  it("sets its whole synopsis under the head, no wider than reading, with room under it", async () => {
    await watchedFilmPage();
    const about = document.querySelector<HTMLElement>(".title-head__about");
    const paragraphs = [...(about?.querySelectorAll<HTMLElement>(":scope > p") ?? [])];
    expect(paragraphs.length).toBeGreaterThan(0);
    const reading = tokenPx("--size-reading");
    for (const paragraph of paragraphs) {
      expect(paragraph.getBoundingClientRect().width).toBeLessThanOrEqual(reading + 0.5);
    }
    // What follows it is set apart by its paragraph's foot and its own: --space-2 and --space-4.
    const last = paragraphs.at(-1)?.getBoundingClientRect() ?? new DOMRect();
    const whole = about?.getBoundingClientRect() ?? new DOMRect();
    expect(whole.bottom - last.bottom).toBeCloseTo(tokenPx("--space-2") + tokenPx("--space-4"), 0);
  });

  it("draws Play as its triangle alone, at an icon button's size, between the ⏮ and ⏭'s place, named Play", async () => {
    await watchedFilmPage();
    const play = document.querySelector<HTMLElement>(".title__play-link");
    expect(play?.getAttribute("aria-label")).toBe("Play");
    expect(play?.textContent).toBe("");
    const box = play?.getBoundingClientRect() ?? new DOMRect();
    expect(box.width).toBeCloseTo(tokenPx("--size-control"), 0);
    expect(box.height).toBeCloseTo(tokenPx("--size-control"), 0);
    const icon = play?.querySelector("svg")?.getBoundingClientRect() ?? new DOMRect();
    expect(icon.width).toBeCloseTo(24, 0);
    expect(icon.height).toBeCloseTo(24, 0);
  });

  // The owner, 2026-12-22: "The resume button takes up too much space" (D790). Partway, Play is its
  // triangle alone as where nothing was watched, and where its person stopped stands on a line of its
  // own between the facts and the actions row.
  it("draws Resume as Play's triangle alone, where its person stopped on its own line above the actions row", async () => {
    await page.viewport(390, 844);
    const resuming = {
      ...film,
      runtimeMs: 123 * 60_000,
      versions: [
        {
          id: 1,
          files: [{ id: 1030, path: "/m/a.mkv", streams: [], resumePositionMs: 2_094_000 }],
        },
      ],
    };
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /items/103": resuming }, "/titles/103"),
    );
    await expect
      .poll(() => document.querySelector("a.title__play-link")?.getAttribute("aria-label"))
      .toBe("Resume from 34:54");
    const play = document.querySelector<HTMLElement>("a.title__play-link")!;
    expect(play.textContent).toBe("");
    const progress = document.querySelector<HTMLElement>(".title-head__progress")!;
    expect(progress.textContent).toBe("34:54 / 2:03:00");
    const row = document
      .querySelector<HTMLElement>(".title-head__actions")!
      .getBoundingClientRect();
    // Under the name, its facts under the poster now (D797).
    const name = document
      .querySelector<HTMLElement>("h1.title-head__name")!
      .getBoundingClientRect();
    const line = progress.getBoundingClientRect();
    expect(line.top).toBeGreaterThanOrEqual(name.bottom);
    expect(line.bottom).toBeLessThanOrEqual(row.top);
    // The row no taller than Play's own box: no words in it wrapping to a second line.
    expect(play.getBoundingClientRect().height).toBeLessThanOrEqual(tokenPx("--size-control") + 1);
  });

  it("lays Play out in the actions row itself, its holder drawing no box of its own", async () => {
    await watchedFilmPage();
    const main = document.querySelector<HTMLElement>(".title-head__main");
    expect(main).not.toBeNull();
    const holder = main?.getBoundingClientRect() ?? new DOMRect(0, 0, 1, 1);
    expect([holder.width, holder.height]).toEqual([0, 0]);
  });
});
