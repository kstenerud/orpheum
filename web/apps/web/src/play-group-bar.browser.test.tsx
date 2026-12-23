// SPDX-License-Identifier: MPL-2.0

/**
 * A Watch Together guest's heading as a real browser lays it out, with the stylesheets the viewer
 * loads: said and not shown, the bar being every guest's top bar (D752 §4). The guest's ⏮ and ⏭ are the Play page's overlay's (player-overlay-layout.browser.test.tsx); the
 * line that the host controls the film sits in that overlay's heading (D774 §7).
 */

import "./tokens.css";
import "./base.css";
import "./player-overlay.css";
import "./together-viewer.css";
import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { mount } from "./test-dom.tsx";

describe("a Watch Together guest's heading, laid out by a real browser", () => {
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
