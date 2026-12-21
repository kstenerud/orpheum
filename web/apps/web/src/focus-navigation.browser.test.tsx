// SPDX-License-Identifier: MPL-2.0

/**
 * Moving focus over a page of text by a remote's keys in a real browser (focus-navigation.ts): the
 * text between two controls is scrolled through before the next control takes focus, so it is read
 * rather than jumped past.
 */

import "./tokens.css";
import "./base.css";

import type { CSSProperties, JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { measuredAtRest } from "./test-at-rest.ts";
import { page, userEvent } from "vitest/browser";

import { coversBottomAttribute, growsAttribute, sideAttribute } from "./focus-engine.ts";
import { arrivalMark, beforeArrivalMark, readThroughMark } from "./focus-navigation.ts";
import { PosterRow } from "./poster-row.tsx";
import { scrollIntoViewGently } from "./scroll-into-view.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

/** A page of a control, three screens of text, and another control. */
const longPage = (
  <main>
    <button type="button">above</button>
    <p style={{ height: "1440px" }}>Three screens of text.</p>
    <button type="button">below</button>
  </main>
);

describe("an arrow over a page of text", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  it("scrolls through the text a step at a time before the control after it takes focus, both ways", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(longPage));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("above");
    const scrolls: number[] = [];
    for (let press = 0; press < 8 && document.activeElement?.textContent === "above"; press += 1) {
      await userEvent.keyboard("{ArrowDown}");
      scrolls.push(window.scrollY);
    }
    expect(document.activeElement?.textContent).toBe("below");
    // Each press but the last moved the page on by less than a screen, as Page Down does.
    expect(scrolls.length).toBeGreaterThan(2);
    const steps = scrolls.slice(1, -1).map((at, index) => at - (scrolls[index] ?? 0));
    expect(steps.every((step) => step > 0 && step < window.innerHeight)).toBe(true);
    for (let press = 0; press < 8 && document.activeElement?.textContent === "below"; press += 1) {
      await userEvent.keyboard("{ArrowUp}");
    }
    expect(document.activeElement?.textContent).toBe("above");
    expect(window.scrollY).toBe(0);
  });
});

// A file's whole error in its dialog (failed-files.tsx, the owner, 2026-11-30): a text that takes
// focus to be read, longer than the box it scrolls in.
describe("an arrow on a text read through", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("scrolls its box a step at a time before the control after it takes focus, both ways", async () => {
    await page.viewport(960, 480);
    mounted = await mount(
      withInputLayer(
        <main>
          <div style={{ height: "300px", overflowY: "auto" }}>
            <button type="button">above</button>
            {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- a text read by its arrows */}
            <p tabIndex={0} {...readThroughMark} style={{ height: "1200px", margin: 0 }}>
              Four boxes of text.
            </p>
          </div>
          <button type="button">below</button>
        </main>,
      ),
    );
    const box = mounted.container.querySelector("div");
    const text = mounted.container.querySelector("p");
    if (box === null || text === null) {
      throw new Error("nothing drawn");
    }
    text.focus();
    const scrolls: number[] = [];
    for (let press = 0; press < 8 && document.activeElement === text; press += 1) {
      await userEvent.keyboard("{ArrowDown}");
      scrolls.push(box.scrollTop);
    }
    expect(document.activeElement?.textContent).toBe("below");
    // Each press but the last scrolled the box on by less than the box's height.
    expect(scrolls.length).toBeGreaterThan(2);
    const steps = scrolls.slice(1, -1).map((at, index) => at - (scrolls[index] ?? 0));
    expect(steps.every((step) => step > 0 && step < 300)).toBe(true);
    expect(box.scrollTop + box.clientHeight).toBeGreaterThanOrEqual(box.scrollHeight - 1);
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(text);
    for (let press = 0; press < 8 && document.activeElement === text; press += 1) {
      await userEvent.keyboard("{ArrowUp}");
    }
    expect(document.activeElement?.textContent).toBe("above");
    expect(box.scrollTop).toBe(0);
  });
});

/** Where a control sits on the test's page, in pixels. */
function placedAt(left: number, top: number, width = 120): CSSProperties {
  return { position: "absolute", left, top, width, height: 40 };
}

/**
 * A field alone at the right of its line, a field and a button under it at the left, as Your
 * account's Activate a device lays them; and a grid of three over a short last row of one, with a
 * control up and to the right of that row, outside the grid.
 */
const offTheLinePage = (
  <main style={{ position: "relative", height: "460px" }}>
    <input aria-label="code" style={placedAt(600, 0, 200)} />
    <input aria-label="name" style={placedAt(0, 60, 200)} />
    <button type="button" style={placedAt(220, 60)}>
      activate
    </button>
    <ul data-focus-container="">
      {["one", "two", "three", "four"].map((name, index) => (
        <li key={name} style={placedAt((index % 3) * 140, 200 + Math.floor(index / 3) * 60)}>
          <a href={`#${name}`}>{name}</a>
        </li>
      ))}
    </ul>
    <button type="button" style={placedAt(600, 180)}>
      beside
    </button>
  </main>
);

describe("an arrow with nothing in line that way", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("goes to the nearest control off the line from a loose control, and stays at a grid's short last row", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(offTheLinePage));
    document.querySelector<HTMLElement>('[aria-label="code"]')?.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement?.textContent).toBe("activate");
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("name");
    document.querySelector<HTMLElement>('a[href="#four"]')?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toBe("four");
  });
});

/**
 * A rail of icons down the screen's left, marked as its side, beside a page whose one row of posters
 * stands lower than either icon: a television's navigation (navigation-television.tsx).
 */
const sidePage = (
  <div style={{ position: "relative", height: "460px" }}>
    <nav data-focus-container="" {...{ [sideAttribute]: "left" }}>
      <a href="#home" style={placedAt(0, 0)}>
        home
      </a>
      <a href="#account" style={placedAt(0, 430)}>
        account
      </a>
    </nav>
    <main>
      <ul data-focus-container="">
        {["one", "two"].map((name, index) => (
          <li key={name} style={placedAt(200 + index * 140, 160)}>
            <a href={`#${name}`}>{name}</a>
          </li>
        ))}
      </ul>
    </main>
  </div>
);

describe("an arrow towards what stands at a side of the screen (D722 §11)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("goes to it from a row with none of it in line, and only once the row has nothing more that way", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(sidePage));
    document.querySelector<HTMLElement>('a[href="#two"]')?.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement?.textContent).toBe("one");
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement?.textContent).toBe("home");
    // Left alone reaches it (the owner, 2026-12-16: "Only left should ever expand the rail in the
    // tv"): not Up or Down from a control with an icon of it over or under, off its line.
    document.querySelector<HTMLElement>('a[href="#one"]')?.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement?.textContent).toBe("one");
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("one");
    // Not the other way: nothing stands at the right, and the row's end keeps focus.
    document.querySelector<HTMLElement>('a[href="#two"]')?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toBe("two");
  });
});

/**
 * The navigation's rail fixed down the window's left, its foot (you) under the line the bar of what
 * plays draws across the window's bottom, beside a page taller than the window whose third poster
 * the bar cuts: a computer's shell (navigation-rail.tsx, now-playing.tsx).
 */
const railBesideTallPage = (
  <>
    <nav
      data-focus-container=""
      {...{ [sideAttribute]: "left" }}
      style={{ position: "fixed", left: 0, top: 0, width: "120px", height: "480px" }}
    >
      <a href="#home" style={placedAt(0, 0)}>
        home
      </a>
      <a href="#you" style={placedAt(0, 400)}>
        you
      </a>
    </nav>
    <main style={{ position: "relative", height: "1400px" }}>
      <ul data-focus-container="">
        {[
          ["first", 40],
          ["second", 250],
          ["third", 400],
        ].map(([name, top]) => (
          <li key={name} style={placedAt(200, Number(top))}>
            <a href={`#${String(name)}`}>{name}</a>
          </li>
        ))}
      </ul>
    </main>
    <div
      {...{ [coversBottomAttribute]: "" }}
      style={{ position: "fixed", left: 0, bottom: 0, width: "100%", height: "60px" }}
    />
  </>
);

describe("the rail's foot under the bar of what plays (the owner, 2026-12-21)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  it("moves no poster as Down goes to it, nor at Down on it, where nothing is below", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(railBesideTallPage));
    document.querySelector<HTMLElement>('a[href="#home"]')?.focus();
    // A test before left the browser's own smooth scroll of its page running on into this page.
    await measuredAtRest(expect, () => window.scrollY);
    window.scrollTo(0, 0);
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("you");
    expect(await measuredAtRest(expect, () => window.scrollY)).toBe(0);
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("you");
    expect(await measuredAtRest(expect, () => window.scrollY)).toBe(0);
  });

  it("goes Right to the lowest poster shown whole, not the one the bar cuts level with it", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(railBesideTallPage));
    document.querySelector<HTMLElement>('a[href="#you"]')?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toBe("second");
  });
});

/**
 * A shell's banner across the top, its place straight above a page's list of two posters, with the
 * list's tools at the right of the line above the list, as Films, Series and Libraries lay them over
 * a list shorter than a row.
 */
const shortListPage = (
  <div style={{ position: "relative", height: "460px" }}>
    <header data-focus-container="">
      <a href="#home" style={placedAt(0, 0)}>
        home
      </a>
    </header>
    <main>
      <div data-focus-container="">
        <button type="button" style={placedAt(600, 80)}>
          search
        </button>
      </div>
      <ul data-focus-container="">
        {["one", "two"].map((name, index) => (
          <li key={name} style={placedAt(index * 140, 160)}>
            <a href={`#${name}`}>{name}</a>
          </li>
        ))}
      </ul>
    </main>
  </div>
);

describe("Up from a page's content with nothing in it straight above", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("goes to what is above in the page before the banner straight above, then the banner", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(shortListPage));
    document.querySelector<HTMLElement>('a[href="#one"]')?.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement?.textContent).toBe("search");
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement?.textContent).toBe("home");
  });
});

/**
 * A grid of three hundred tiles, ten to a row, one hidden tile in the row below the first, and a
 * button at the right of the grid's first row, outside it.
 */
const largeGridPage = (
  <main style={{ position: "relative", height: "3200px" }}>
    <ul data-focus-container="">
      {Array.from({ length: 300 }, (_, index) => (
        <li key={index} style={placedAt((index % 10) * 70, Math.floor(index / 10) * 60, 60)}>
          <a href={`#tile-${String(index)}`} style={index === 10 ? { visibility: "hidden" } : {}}>
            {`tile ${String(index)}`}
          </a>
        </li>
      ))}
    </ul>
    <button type="button" style={placedAt(800, 0)}>
      beside
    </button>
  </main>
);

/** How many times each of an element's costly readings ran while act did. */
async function readingsDuring(act: () => Promise<void>): Promise<{ boxes: number; drawn: number }> {
  const boxes = vi.spyOn(Element.prototype, "getBoundingClientRect");
  const drawn = vi.spyOn(Element.prototype, "getClientRects");
  try {
    await act();
    return { boxes: boxes.mock.calls.length, drawn: drawn.mock.calls.length };
  } finally {
    boxes.mockRestore();
    drawn.mockRestore();
  }
}

describe("an arrow over a large grid", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // A press on a TV reads every tile's box, a thousand once a library is scrolled: whether a tile can
  // take focus is asked of the winner alone, and the grid is not read again when the search widens.
  it("asks whether a tile can take focus only of the nearest, and reads the grid once as it widens", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(largeGridPage));
    document.querySelector<HTMLElement>('a[href="#tile-0"]')?.focus();
    const down = await readingsDuring(() => userEvent.keyboard("{ArrowDown}"));
    // The hidden tile straight below is passed over for the next drawn one.
    expect(document.activeElement?.textContent).toBe("tile 20");
    expect(down.drawn).toBeLessThan(20);
    document.querySelector<HTMLElement>('a[href="#tile-9"]')?.focus();
    const right = await readingsDuring(() => userEvent.keyboard("{ArrowRight}"));
    expect(document.activeElement?.textContent).toBe("beside");
    expect(right.boxes).toBeLessThan(400);
  });
});

/**
 * A list's grid of two rows of three, still growing down or not, and a column of letters at its
 * right reaching below it, as the alphabet rail beside Films and Series.
 */
function growingGridPage(isGrowing: boolean): JSX.Element {
  return (
    <main style={{ position: "relative", height: "460px" }}>
      <ul data-focus-container="" {...(isGrowing ? { [growsAttribute]: "down" } : {})}>
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} style={placedAt((index % 3) * 140, Math.floor(index / 3) * 60)}>
            <a href={`#tile-${String(index)}`}>{`tile ${String(index)}`}</a>
          </li>
        ))}
      </ul>
      <ol data-focus-container="">
        {["A", "Y"].map((letter, index) => (
          <li key={letter} style={placedAt(700, index * 300, 40)}>
            <a href={`#letter-${letter}`}>{letter}</a>
          </li>
        ))}
      </ol>
    </main>
  );
}

describe("Down from a grid's last row while its next page loads (the owner, 2026-11-11)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("stays on the tile while the grid grows, and leaves for the letters once it does not", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(growingGridPage(true)));
    document.querySelector<HTMLElement>('a[href="#tile-4"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("tile 4");
    mounted.unmount();
    mounted = await mount(withInputLayer(growingGridPage(false)));
    document.querySelector<HTMLElement>('a[href="#tile-4"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("Y");
  });
});

/**
 * A shell's banner across the top, its place above both a list's alphabet rail and the list's
 * tools left of the rail, the rail's first letter the nearer under it.
 */
const railUnderTheBannerPage = (
  <div style={{ position: "relative", height: "460px" }}>
    <header data-focus-container="">
      <a href="#home" style={placedAt(700, 0)}>
        home
      </a>
    </header>
    <main>
      <button type="button" style={placedAt(600, 100)}>
        search
      </button>
      <ol data-focus-container="">
        <li style={placedAt(800, 80, 40)}>
          <button type="button">A</button>
        </li>
        <li style={placedAt(800, 130, 40)}>
          <button type="button">B</button>
        </li>
      </ol>
    </main>
  </div>
);

describe("an arrow entering the page from the banner over the alphabet rail", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("comes back down to the list's tools it left by the straight run, not the nearer letter under the banner's place (D775 §2)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(railUnderTheBannerPage));
    document.querySelector<HTMLElement>("main > button")?.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement?.textContent).toBe("home");
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("search");
    // Given focus, not reached by the run, the banner's place goes by its own measure.
    document.querySelector<HTMLElement>('a[href="#home"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("A");
  });
});

/** A wide bar of tools over a row of six posters, the fifth's left 560 pixels in. */
const wideBarOverARowPage = (
  <main style={{ position: "relative", height: "300px" }}>
    <button type="button" style={placedAt(0, 0, 820)}>
      tools
    </button>
    <ul data-focus-container="">
      {[1, 2, 3, 4, 5, 6].map((poster) => (
        <li key={poster} style={placedAt((poster - 1) * 140, 80)}>
          <a href={`#poster-${String(poster)}`}>poster {poster}</a>
        </li>
      ))}
    </ul>
  </main>
);

describe("a straight run of arrows through a wide control (D775 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("comes back Down to the fifth poster it went Up from, not the bar's first", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(wideBarOverARowPage));
    document.querySelector<HTMLElement>('a[href="#poster-5"]')?.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement?.textContent).toBe("tools");
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("poster 5");
  });

  it("starts a new run where focus was given to the bar, Down then going by the bar's own measure", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(wideBarOverARowPage));
    document.querySelector<HTMLElement>('a[href="#poster-5"]')?.focus();
    await userEvent.keyboard("{ArrowUp}");
    document.querySelector<HTMLElement>('a[href="#poster-1"]')?.focus();
    document.querySelector<HTMLElement>("main > button")?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("poster 1");
  });
});

/** A column of two posters, the second's top past the window's bottom edge. */
const tallColumnPage = (
  <main style={{ position: "relative", height: "1200px" }}>
    <ul data-focus-container="">
      {["upper", "lower"].map((name, index) => (
        <li key={name} style={{ ...placedAt(0, 40 + index * 460, 200), height: 300 }}>
          <a href={`#${name}`} style={{ display: "block", height: "300px" }}>
            {name}
          </a>
        </li>
      ))}
    </ul>
  </main>
);

describe("Down to a poster below the window's bottom edge (the owner, 2026-11-17)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  it("shows the poster's focus ring whole above the edge, as it does below the banner going up", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(tallColumnPage));
    document.querySelector<HTMLElement>('a[href="#upper"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    const lower = document.activeElement;
    expect(lower?.textContent).toBe("lower");
    const ringWidth = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-width"),
    );
    // The ring is drawn outside the poster's box, two widths of it (tokens.css).
    const ringBottom = (lower?.getBoundingClientRect().bottom ?? Infinity) + 2 * ringWidth;
    expect(ringBottom).toBeLessThanOrEqual(document.documentElement.clientHeight);
  });
});

describe("Up to a row the page's top shows whole (the lead's Fire TV, 2026-12-13)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  it("scrolls to the page's top, its heading clear of the banner, not only as far as the row needs", async () => {
    await page.viewport(960, 480);
    mounted = await mount(
      withInputLayer(
        <main style={{ height: "1600px" }}>
          <div data-focus-covers-top="" style={{ position: "fixed", top: 0, height: "60px" }} />
          <h1 style={{ margin: "80px 0 0", height: "40px" }}>Heading</h1>
          <button type="button" style={{ display: "block", height: "200px" }}>
            first
          </button>
        </main>,
      ),
    );
    const first = page.getByRole("button", { name: "first" }).element() as HTMLElement;
    const heading = page.getByRole("heading").element();
    // Left where a walk down the page and back up leaves it: the row's top above the banner's edge.
    window.scrollTo(0, 100);
    scrollIntoViewGently(first, true);
    expect(window.scrollY).toBe(0);
    expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(60);
  });

  it("scrolls only as far as it needs to one the page's top would not show whole", async () => {
    await page.viewport(960, 480);
    mounted = await mount(
      withInputLayer(
        <main style={{ height: "1600px" }}>
          <div data-focus-covers-top="" style={{ position: "fixed", top: 0, height: "60px" }} />
          <p style={{ margin: 0, height: "400px" }}>Above.</p>
          <button type="button" style={{ display: "block", height: "200px" }}>
            second
          </button>
        </main>,
      ),
    );
    const second = page.getByRole("button", { name: "second" }).element() as HTMLElement;
    window.scrollTo(0, 500);
    scrollIntoViewGently(second, true);
    expect(second.getBoundingClientRect().top).toBe(72);
  });
});

/** A page of text, then a row of posters under its heading, the banner over the page's top. */
const rowUnderItsHeadingPage = (
  <main style={{ height: "1600px" }}>
    <div data-focus-covers-top="" style={{ position: "fixed", top: 0, height: "60px" }} />
    <p style={{ margin: 0, height: "400px" }}>Above.</p>
    <section aria-labelledby="row-heading">
      <h2 id="row-heading" style={{ margin: 0, height: "24px" }}>
        Row
      </h2>
      <PosterRow headingId="row-heading">
        <li>
          <a href="#card" style={{ display: "block", width: "120px", height: "180px" }}>
            card
          </a>
        </li>
      </PosterRow>
    </section>
  </main>
);

describe("Up to a row of posters under its heading (the owner, 2026-12-14)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  /** The card and the row's heading, the page scrolled so the card's top is above the banner's edge. */
  async function scrolledPastTheRow(): Promise<{ card: HTMLElement; heading: Element }> {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(rowUnderItsHeadingPage));
    const card = page.getByRole("link", { name: "card" }).element() as HTMLElement;
    window.scrollTo(0, 400);
    return { card, heading: page.getByRole("heading", { name: "Row" }).element() };
  }

  it("scrolls on until the row's heading is clear of the banner, not only as far as the card needs", async () => {
    const { card, heading } = await scrolledPastTheRow();
    scrollIntoViewGently(card, true);
    expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(72);
    // Not to the page's top: the row does not show whole there.
    expect(window.scrollY).toBeGreaterThan(0);
  });

  it("scrolls no further than the card needs where focus was not moved to it", async () => {
    const { card } = await scrolledPastTheRow();
    scrollIntoViewGently(card, false);
    expect(card.getBoundingClientRect().top).toBe(72);
  });
});

describe("focus given to what is too tall to show whole (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
  });

  it("leaves the page where it is while the top is in the view's upper half, and scrolls to one lower", async () => {
    await page.viewport(640, 300);
    mounted = await mount(
      <main>
        <p style={{ height: "100px", margin: 0 }}>Above.</p>
        <button type="button" style={{ display: "block", height: "320px" }}>
          film
        </button>
        <p style={{ height: "200px", margin: 0 }}>Between.</p>
        <button type="button" style={{ display: "block", height: "320px" }}>
          lower
        </button>
      </main>,
    );
    const film = page.getByRole("button", { name: "film" }).element() as HTMLElement;
    const lower = page.getByRole("button", { name: "lower" }).element() as HTMLElement;
    scrollIntoViewGently(film, true);
    expect(window.scrollY).toBe(0);
    scrollIntoViewGently(lower, true);
    expect(window.scrollY).toBeGreaterThan(0);
    expect(lower.getBoundingClientRect().top).toBeLessThan(150);
  });
});

/**
 * A title's page: the way up over its poster, its Play beside the poster and marked the arrival, and
 * its list under both, straight below the way up.
 */
const titlePage = (
  <main style={{ position: "relative", height: "460px" }}>
    <nav {...beforeArrivalMark}>
      <a href="#up" style={placedAt(0, 0, 40)}>
        up
      </a>
    </nav>
    <div {...arrivalMark}>
      <button type="button" style={placedAt(280, 120)}>
        play
      </button>
    </div>
    <a href="#list" style={placedAt(0, 380, 300)}>
      list
    </a>
  </main>
);

/** A list's page: the way up, its tools under it, and its first poster, the arrival, under those. */
const listPage = (
  <main style={{ position: "relative", height: "460px" }}>
    <nav {...beforeArrivalMark}>
      <a href="#up" style={placedAt(0, 0, 40)}>
        up
      </a>
    </nav>
    <button type="button" style={placedAt(0, 60)}>
      tools
    </button>
    <a href="#poster" style={placedAt(0, 200)} {...arrivalMark}>
      poster
    </a>
  </main>
);

describe("Down from the way up (a walk of staging, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("goes to the page's arrival beside what is under it, not past it to the list below", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(titlePage));
    document.querySelector<HTMLElement>('a[href="#up"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("play");
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("list");
  });

  it("goes to what lies between it and the arrival first", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    document.querySelector<HTMLElement>('a[href="#up"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("tools");
  });
});
