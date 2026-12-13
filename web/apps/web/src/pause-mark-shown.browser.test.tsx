// SPDX-License-Identifier: MPL-2.0

/** The pause mark (pause-mark-shown.tsx) as a real browser lays it out over a frame. */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { PauseMarkShown } from "./pause-mark-shown.tsx";
import { mount } from "./test-dom.tsx";

// D701 §2, the owner, 2026-12-13: "It should be the pause pill, sized to be about 1/3 the smaller
// dimension (not sure, we'll have to test and see). No text. It pops up, partially translucent,
// stays 0.5s, and then fades out gracefully"; then "showing and immediately starting the fade (no
// 0.5s delay) … fade quickly at the start and slowly at the end", and "Let the fade run under
// reduced motion too".
describe("the pause mark, laid out by a real browser (D701 §2)", () => {
  it("is a round, partly translucent disc a third of its frame's smaller side, its words unseen", async () => {
    const mounted = await mount(
      <div style={{ position: "relative", width: "600px", height: "300px" }}>
        <PauseMarkShown mark={{ count: 1 }} />
      </div>,
    );
    try {
      const disc = mounted.container.querySelector<HTMLElement>(".pause-mark__disc");
      const said = mounted.container.querySelector<HTMLElement>(".pause-mark__said");
      if (disc === null || said === null) {
        throw new Error("no pause mark drawn");
      }
      const box = disc.getBoundingClientRect();
      expect(box.width).toBeCloseTo(0.33 * 300, 0);
      expect(box.height).toBeCloseTo(box.width, 0);
      const style = getComputedStyle(disc);
      expect(Number(style.opacity)).toBeCloseTo(0.6);
      expect(parseFloat(style.borderTopLeftRadius)).toBeGreaterThanOrEqual(box.width / 2);
      expect(said.textContent).toBe("Paused");
      expect(said.getBoundingClientRect().width).toBeLessThanOrEqual(1);
      // It fades from its first moment, a second long, quickly then slowly.
      const fade = getComputedStyle(mounted.container.querySelector(".pause-mark")!);
      expect(fade.animationName).toBe("pause-mark-fade");
      expect(fade.animationDuration).toBe("1s");
      expect(fade.animationDelay).toBe("0s");
      expect(fade.animationTimingFunction).toBe("cubic-bezier(0.33, 1, 0.68, 1)");
    } finally {
      mounted.unmount();
    }
  });
});
