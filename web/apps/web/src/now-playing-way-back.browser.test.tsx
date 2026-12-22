// SPDX-License-Identifier: MPL-2.0

// The way back in the bar, laid out in a real browser: its poster the bar's own (P3, D787).

import "./tokens.css";
import "./base.css";
import "./i18n.ts";
import "./now-playing.css";
import "./player-back.css";
import "./poster.css";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { BackArrow } from "./player-back.tsx";
import { Poster } from "./poster.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("the bar's way back on its film's Play page (P1–P3)", () => {
  it.each([
    ["a computer's", { bar: "now-playing", width: 1280, height: 800 }],
    ["a phone's", { bar: "now-playing now-playing--phone", width: 392, height: 675 }],
  ] as const)(
    "has a poster as tall as %s bar's own off it",
    async (_form, { bar, width, height }) => {
      await page.viewport(width, height);
      mounted = await mount(
        withServices(
          <section className={bar}>
            <div className="now-playing__film-row">
              <span className="now-playing__thumb">
                <span />
              </span>
            </div>
            <div className="now-playing__film-row">
              <BackArrow parent={undefined} film={{ posterSha256: undefined, title: "A film" }} />
            </div>
          </section>,
          servedBy({}),
        ),
      );
      const thumb = mounted.container.querySelector(".now-playing__thumb");
      const poster = mounted.container.querySelector(".player-back__poster");
      if (thumb === null || poster === null) {
        throw new Error("no poster drawn");
      }
      const off = thumb.getBoundingClientRect();
      const on = poster.getBoundingClientRect();
      expect(off.height).toBeGreaterThan(40);
      expect(Math.abs(on.height - off.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(on.width - off.width)).toBeLessThanOrEqual(1);
    },
  );
});

// The owner, 2026-12-22: the bar's "No poster" was drawn clipped, its words wider than the square.
describe("the bar's blank poster, where a film has none", () => {
  it.each([
    ["a computer's", { bar: "now-playing", width: 1280, height: 800 }],
    ["a phone's", { bar: "now-playing now-playing--phone", width: 392, height: 675 }],
  ] as const)(
    "draws %s bar its mark alone, no words clipped",
    async (_form, { bar, width, height }) => {
      await page.viewport(width, height);
      mounted = await mount(
        withServices(
          <section className={bar}>
            <div className="now-playing__film-row">
              <span className="now-playing__thumb">
                <Poster sourceSha256={undefined} isTile />
              </span>
            </div>
            <div className="now-playing__film-row">
              <BackArrow parent={undefined} film={{ posterSha256: undefined, title: "A film" }} />
            </div>
          </section>,
          servedBy({}),
        ),
      );
      const blanks = [...mounted.container.querySelectorAll<HTMLElement>(".poster--blank")];
      expect(blanks).toHaveLength(2);
      for (const blank of blanks) {
        expect(blank.querySelector(".poster__clapperboard")?.getClientRects().length).toBe(1);
        expect(blank.querySelector(".poster__caption")?.getClientRects().length).toBe(0);
        expect(blank.scrollWidth).toBeLessThanOrEqual(blank.clientWidth);
      }
    },
  );
});
