// SPDX-License-Identifier: MPL-2.0

/**
 * An arrow between a list and what stands alongside it in a real browser (focus-alongside.ts): a
 * grid of posters and the alphabet rail beside it, under the list's tools.
 */

import "./tokens.css";
import "./base.css";

import type { CSSProperties, JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { alongsideAttribute, listAttribute } from "./focus-alongside.ts";
import { rovingAttribute } from "./focus-engine.ts";
import { standTabStopAt } from "./roving-tab-stop.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

/** Where a control sits on the test's page, in pixels. */
function placedAt(left: number, top: number, height: number): CSSProperties {
  return { position: "absolute", left, top, width: 150, height };
}

/** What fills the place its item is given. */
const filling: CSSProperties = { display: "block", width: "100%", height: "100%" };

const letters = ["A", "B", "C", "D", "E", "F", "G"];

/**
 * A list's tool toolTop pixels down, at the top level with the rail's first letter; a grid of three
 * rows of two posters, their middles 120, 260 and 400 pixels down; and at the right the rail, a
 * letter every 60 pixels from the top, their middles 20, 80, 140, 200, 260, 320 and 380 down.
 */
const listPageWithTool = (toolTop: number): JSX.Element => (
  <main style={{ position: "relative", height: "470px" }}>
    <button type="button" style={placedAt(400, toolTop, 40)}>
      sort
    </button>
    <ul data-focus-container="" {...{ [listAttribute]: "" }}>
      {[0, 1, 2].flatMap((row) =>
        [0, 1].map((column) => (
          <li
            key={`${String(row)}-${String(column)}`}
            style={placedAt(column * 200, 60 + row * 140, 120)}
          >
            <a href={`#poster-${String(row)}-${String(column)}`} style={filling}>
              poster {row} {column}
            </a>
          </li>
        )),
      )}
    </ul>
    <ol data-focus-container="" {...{ [alongsideAttribute]: "left" }}>
      {letters.map((letter, index) => (
        <li key={letter} style={placedAt(800, index * 60, 40)}>
          <button type="button" style={filling}>
            {letter}
          </button>
        </li>
      ))}
    </ol>
  </main>
);

/** The page with its tool at the top, level with the rail's first letter. */
const listPage = listPageWithTool(0);

/** Gives focus to the page's control with this text. */
function focusOn(text: string): void {
  const control = [...document.querySelectorAll<HTMLElement>("a, button")].find(
    (each) => each.textContent === text,
  );
  if (control === undefined) {
    throw new Error(`no control ${text}`);
  }
  control.focus();
}

/** The text of what has focus. */
function focused(): string | null | undefined {
  return document.activeElement?.textContent;
}

describe("an arrow between a grid of posters and the alphabet rail beside it (the owner, 2026-12-16)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("goes from a poster to the letter nearest its middle, once the row has no more posters that way", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    focusOn("poster 0 0");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("poster 0 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("C");
    focusOn("poster 1 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("E");
  });

  it("goes from a letter to the poster nearest it in height, and Right again back to that letter, not the one nearest the poster's middle (D775 §2)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    focusOn("B");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("poster 0 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("B");
    focusOn("G");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("poster 2 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("G");
  });

  it("starts a new run at a turn: Down from the poster a letter led to, then Right, goes to the letter nearest that poster's middle (D775 §2)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    focusOn("B");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("poster 0 1");
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe("poster 1 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("E");
  });

  it("starts a new run where focus was given, not moved by an arrow (D775 §2)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    focusOn("B");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("poster 0 1");
    focusOn("poster 0 0");
    focusOn("poster 0 1");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("C");
  });

  it("goes from the tools to the letter level with them, not the first nor the one the rail's tab stop stands at, and Left again back to the tools (D775 §3)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPageWithTool(120)));
    const rail = document.querySelector("ol");
    const railLetters = [...(rail?.querySelectorAll("button") ?? [])];
    for (const letter of railLetters) {
      letter.setAttribute(rovingAttribute, "");
    }
    const stop = railLetters[5];
    if (rail === null || stop === undefined) {
      throw new Error("no rail");
    }
    standTabStopAt(rail, stop);
    expect(stop.tabIndex).toBe(0);
    focusOn("sort");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("C");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("sort");
  });

  it("goes from the rail's first letter to the tools level with it, nearer than any poster, however focus came to the letter (D775 §3)", async () => {
    await page.viewport(960, 480);
    mounted = await mount(withInputLayer(listPage));
    focusOn("sort");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("A");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("sort");
    await userEvent.keyboard("{ArrowRight}{ArrowDown}{ArrowUp}");
    expect(focused()).toBe("A");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("sort");
    focusOn("A");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("sort");
  });
});
