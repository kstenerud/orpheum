// SPDX-License-Identifier: MPL-2.0

/**
 * An arrow's search over a grid whose items off screen the browser skips laying out
 * (content-visibility: auto), as a real browser skips them: it reads no box inside a skipped item,
 * each such read laying the page out again (the Fire TV's trace, 2026-11-11), and still moves to
 * the tile below; and a page's arrival in such a grid is found asking only its first tile whether it
 * is drawn, not every one (332 asked held Films' screen 4.4 s on the stick, 2026-11-11).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { nextInContainers } from "./focus-containers.ts";
import { focusContainerAttribute, geometricFocus } from "./focus-engine.ts";
import { arrivalMark, focusAndShow, startIn } from "./focus-navigation.ts";
import { measuredAtRest } from "./test-at-rest.ts";

/** A grid of rows of four links, each in an item the browser skips while it is off screen. */
function gridOf(rows: number): HTMLElement {
  const grid = document.createElement("ul");
  grid.setAttribute(focusContainerAttribute, "");
  grid.style.cssText =
    "display: grid; grid-template-columns: repeat(4, 100px); gap: 12px; margin: 0; padding: 0; list-style: none";
  for (let index = 0; index < rows * 4; index += 1) {
    const item = document.createElement("li");
    item.style.cssText = "content-visibility: auto; contain-intrinsic-size: auto 200px";
    const link = document.createElement("a");
    link.href = `#tile-${String(index)}`;
    link.textContent = `Tile ${String(index)}`;
    link.style.cssText = "display: block; height: 180px";
    item.append(link);
    grid.append(item);
  }
  document.body.append(grid);
  return grid;
}

/** Two animation frames: the browser has decided which items it skips. */
async function framesPassed(): Promise<void> {
  for (let frame = 0; frame < 2; frame += 1) {
    // eslint-disable-next-line no-restricted-syntax -- no condition is known for the browser having decided what it skips (test audit 2026-12-12, T6)
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("an arrow's search over items the browser skips (content-visibility: auto)", () => {
  it("reads no box inside a skipped item, and moves to the tile below", async () => {
    await page.viewport(960, 480);
    const grid = gridOf(30);
    await framesPassed();
    const links = [...grid.querySelectorAll("a")];
    const skipped = links.filter((link) => !link.checkVisibility({ contentVisibilityAuto: true }));
    expect(skipped.length).toBeGreaterThan(40);
    const from = links[1];
    if (from === undefined) {
      throw new Error("no tile");
    }
    from.focus();
    const boxRead = vi.spyOn(Element.prototype, "getBoundingClientRect");
    const next = nextInContainers(from, "down", { root: document.body, engine: geometricFocus });
    expect(next?.textContent).toBe("Tile 5");
    expect(
      boxRead.mock.contexts.filter((element) => skipped.some((link) => link === element)),
    ).toEqual([]);
  });

  it("finds a grid's arrival asking no tile past the first whether it is drawn", async () => {
    await page.viewport(960, 480);
    const main = document.createElement("main");
    const grid = gridOf(30);
    for (const [name, value] of Object.entries(arrivalMark)) {
      grid.setAttribute(name, value);
    }
    main.append(grid);
    document.body.append(main);
    await framesPassed();
    const links = [...grid.querySelectorAll("a")];
    const rectsRead = vi.spyOn(Element.prototype, "getClientRects");
    expect(startIn(document.body)).toBe(links[0]);
    expect(rectsRead.mock.contexts.filter((element) => element !== links[0])).toEqual([]);
  });
});

describe("a control focused far down a list whose items the browser skips (content-visibility: auto)", () => {
  // The rows a scroll brings into view are laid out at their own size a frame after it, and moved
  // the film past the window's bottom (the v0.8.2 tag's CI, 2026-11-17).
  it("is kept in view as the rows the scroll brings into view are laid out taller than guessed", async () => {
    await page.viewport(960, 480);
    const grid = gridOf(40);
    for (const link of grid.querySelectorAll("a")) {
      link.style.height = "400px";
    }
    await framesPassed();
    const far = grid.querySelectorAll("a")[4 * 30];
    if (far === undefined || far.checkVisibility({ contentVisibilityAuto: true })) {
      throw new Error("no skipped tile far down");
    }
    focusAndShow(far, true);
    // At rest, not after a count of frames: the rows the scroll brings near are laid out a frame or
    // more after it, each moving the tile.
    await measuredAtRest(expect, () => ({
      bottom: far.getBoundingClientRect().bottom,
      top: window.scrollY,
    }));
    expect(far.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight + 1);
  });
});
