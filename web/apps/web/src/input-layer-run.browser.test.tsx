// SPDX-License-Identifier: MPL-2.0

/**
 * Where focus goes in a frame's page as it opens (input-layer-run.ts arrivalOpenedFrom), in a real
 * browser, which alone says what takes focus: by what opened the page, not by how much of it was
 * drawn when it was asked.
 */

import "./tokens.css";
import "./base.css";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { arrivalMark } from "./focus-navigation.ts";
import { arrivalOpenedFrom } from "./input-layer-run.ts";
import { listedPagesMenuMark, listedPagesPageMark } from "./listed-pages-focus.ts";
import { mount, type Mounted } from "./test-dom.tsx";

/** A place of the navigation, and a frame: its menu, and beside it a page that may have drawn its line. */
function frame(isLineDrawn: boolean): JSX.Element {
  return (
    <>
      <a href="/admin">place</a>
      <main>
        <nav {...listedPagesMenuMark}>
          <a href="/admin/one" aria-current="page">
            row
          </a>
          <a href="/admin/two">other row</a>
        </nav>
        <div {...listedPagesPageMark}>
          <div {...arrivalMark}>{isLineDrawn ? <a href="/admin/line">line</a> : null}</div>
        </div>
      </main>
    </>
  );
}

/** The link called name. */
function link(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>("a")].find(
    (element) => element.textContent === name,
  );
  if (found === undefined) {
    throw new Error(`no link ${name}`);
  }
  return found;
}

/** The frame's main content, the root a page's arrival is asked of. */
function main(): HTMLElement {
  const found = document.querySelector("main");
  if (found === null) {
    throw new Error("no main");
  }
  return found;
}

describe("the arrival of a frame's page as it opens", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // D732 §4. Focus stayed on the menu's row where the line was drawn by the first asking, and took
  // the line only where it was drawn after: a test of Back to Needs attention failed by it in one
  // browser, some runs (found 2026-12-16).
  it("is the page's marked arrival, opened by its address with focus on nothing, the line drawn with the menu", async () => {
    mounted = await mount(frame(true));
    expect(arrivalOpenedFrom(document.body, false)(main())?.textContent).toBe("line");
  });

  it("is the menu's row, opened by its address, until the page draws its line", async () => {
    mounted = await mount(frame(false));
    expect(arrivalOpenedFrom(document.body, false)(main())?.textContent).toBe("row");
  });

  // D732 §1.
  it("is the menu's row, entered from a place of the navigation, and stays it as the page draws its line", async () => {
    mounted = await mount(frame(true));
    link("place").focus();
    const arrivalOf = arrivalOpenedFrom(link("place"), false);
    expect(arrivalOf(main())?.textContent).toBe("row");
    link("row").focus();
    expect(arrivalOf(main())?.textContent).toBe("row");
  });
});
