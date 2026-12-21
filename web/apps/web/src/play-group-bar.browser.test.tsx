// SPDX-License-Identifier: MPL-2.0

/**
 * A Watch Together guest by link's top bar as a real browser lays it out, with the stylesheets the
 * viewer loads (D555 §9): the product's mark and the session's name, then Cast and Leave at its end.
 * The guest's ⏮ and ⏭ are the Play page's overlay's (player-overlay-layout.browser.test.tsx); the
 * line that the host controls the film sits in that overlay's heading (D774 §7).
 */

import "./tokens.css";
import "./base.css";
import "./player-overlay.css";
import "./together-viewer.css";
import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { Cluster } from "./layout.tsx";
import { mount } from "./test-dom.tsx";

describe("a Watch Together guest by link's top bar, laid out by a real browser", () => {
  it("has the mark and the session's name at its start, and Cast and Leave on one row at its end", async () => {
    // As GuestTopBar draws it, over the page's film.
    const mounted = await mount(
      <div className="together-viewer" style={{ width: "900px" }}>
        <Cluster element="header" space="3">
          <img className="together-viewer__logo" alt="Orpheum" style={{ width: "120px" }} />
          <h1 className="together-viewer__heading">Watching together</h1>
          <div className="together-viewer__bar-actions">
            <button type="button">Cast</button>
            <button type="button">Leave</button>
          </div>
        </Cluster>
      </div>,
    );
    try {
      /** The one element of the bar's that selector finds. */
      const drawn = (selector: string): HTMLElement => {
        const found = mounted.container.querySelector<HTMLElement>(selector);
        if (found === null) {
          throw new Error(`the top bar has no ${selector}`);
        }
        return found;
      };
      const bar = drawn("header");
      const logo = drawn("header img");
      const heading = drawn("header h1");
      const cast = drawn(".together-viewer__bar-actions button:first-child");
      const leave = drawn(".together-viewer__bar-actions button:last-child");
      expect(cast.textContent).toBe("Cast");
      expect(leave.textContent).toBe("Leave");
      const box = bar.getBoundingClientRect();
      const [mark, name, before, after] = [logo, heading, cast, leave].map((each) =>
        each.getBoundingClientRect(),
      );
      if (mark === undefined || name === undefined || before === undefined || after === undefined) {
        throw new Error("no boxes");
      }
      expect(after.width).toBeGreaterThan(0);
      // One row, each centred on the same line.
      const middle = (each: DOMRect): number => each.top + each.height / 2;
      expect(Math.abs(middle(mark) - middle(name))).toBeLessThan(2);
      expect(Math.abs(middle(before) - middle(name))).toBeLessThan(2);
      expect(Math.abs(middle(after) - middle(name))).toBeLessThan(2);
      // The mark, then the name, at the bar's start.
      expect(name.left).toBeGreaterThanOrEqual(mark.right);
      expect(mark.left - box.left).toBeLessThan(24);
      // Cast, then Leave, close beside it, at the bar's end.
      expect(after.left).toBeGreaterThanOrEqual(before.right);
      expect(after.left - before.right).toBeLessThan(24);
      // A row of buttons 12 px apart, the space scale's step 3 (D716 §3).
      expect(after.left - before.right).toBeCloseTo(12, 0);
      expect(box.right - after.right).toBeLessThan(24);
      expect(before.left).toBeGreaterThan(name.right);
    } finally {
      mounted.unmount();
    }
  });
});

// D774 §7: where the guest's link gives no play and pause, the line saying so sits in the overlay's
// heading, close under its way up and drawing no paragraph's foot under it, over the picture's shade.
describe("a Watch Together guest's word that the host controls the film, in the overlay's heading", () => {
  it("sits close under the way up, the heading ending where the line does", async () => {
    // As the guest's player draws it (player-overlay.tsx, play-group-film.tsx).
    const mounted = await mount(
      <div className="together-viewer" style={{ width: "900px" }}>
        <div className="player-overlay__heading">
          <a className="player-overlay__up" href="/">
            Back
          </a>
          <p className="together-viewer__host-controls">The host controls the film for everyone.</p>
        </div>
      </div>,
    );
    try {
      const heading = mounted.container.querySelector<HTMLElement>(".player-overlay__heading");
      const up = mounted.container.querySelector<HTMLElement>(".player-overlay__up");
      const line = mounted.container.querySelector<HTMLElement>(".together-viewer__host-controls");
      if (heading === null || up === null || line === null) {
        throw new Error("the heading drew no way up or no line");
      }
      const [box, way, said] = [heading, up, line].map((each) => each.getBoundingClientRect());
      if (box === undefined || way === undefined || said === undefined) {
        throw new Error("no boxes");
      }
      expect(said.height).toBeGreaterThan(0);
      expect(said.top - way.bottom).toBeCloseTo(0, 0);
      expect(box.bottom - said.bottom).toBeCloseTo(0, 0);
    } finally {
      mounted.unmount();
    }
  });

  it("is no bar for a signed-in guest: the heading takes no room, and is still said (the owner, 2026-12-21)", async () => {
    // As GuestTopBar draws it for a guest the shell's banner and bar serve.
    const mounted = await mount(
      <div className="together-viewer" style={{ width: "900px" }}>
        <h1 className="together-viewer__heading together-viewer__heading--said">
          Watching together
        </h1>
        <p>The stage</p>
      </div>,
    );
    try {
      const heading = mounted.container.querySelector("h1");
      const stage = mounted.container.querySelector("p");
      if (heading === null || stage === null) {
        throw new Error("no heading or stage");
      }
      const box = heading.getBoundingClientRect();
      expect(box.width).toBeLessThanOrEqual(1);
      expect(box.height).toBeLessThanOrEqual(1);
      // Out of the flow: what follows starts where the page does.
      expect(
        stage.getBoundingClientRect().top - mounted.container.getBoundingClientRect().top,
      ).toBeLessThan(box.height + 20);
      expect(heading.textContent).toBe("Watching together");
    } finally {
      mounted.unmount();
    }
  });
});
