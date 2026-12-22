// SPDX-License-Identifier: MPL-2.0

/**
 * A title page's cast as a real browser lays it out (credits.css): "All cast and crew" stands apart
 * from the first eight above it, not pressed against the last of them (R70).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { type Credits, TitleCast } from "./credits.tsx";
import { click, mount, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";

const credits: Credits = {
  cast: Array.from({ length: 10 }, (_, index) => ({
    personId: 41 + index,
    name: `Ada Wexcombe ${String(index)}`,
  })),
  directors: null,
  writers: null,
};

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("a title page's All cast and crew (R70)", () => {
  it("stands apart from the cast above it", async () => {
    mounted = await mount(withServices(<TitleCast credits={credits} />));
    await click(mounted.container.querySelector(".credits__fold > summary"));
    const all = mounted.container.querySelector(".credits__all");
    const above = all?.previousElementSibling;
    if (all === null || above === null || above === undefined) {
      throw new Error("All cast and crew, or the cast above it, is not drawn");
    }
    const gap = all.getBoundingClientRect().top - above.getBoundingClientRect().bottom;
    const apart = Number.parseFloat(computedAs("margin-top", "var(--space-3)"));
    expect(apart).toBeGreaterThan(0);
    expect(gap).toBeGreaterThanOrEqual(apart - 0.5);
  });
});

describe("a title page's cast, folded (D791)", () => {
  it("draws only its summary, a press of the page's size, until the summary is pressed", async () => {
    mounted = await mount(withServices(<TitleCast credits={credits} />));
    const summary = mounted.container.querySelector<HTMLElement>(".credits__fold > summary");
    if (summary === null) {
      throw new Error("the cast's summary is not drawn");
    }
    // A closed details keeps its contents laid out but not drawn: checkVisibility says which.
    const isFirstPersonShown = (): boolean | undefined =>
      mounted?.container.querySelector("a.credit")?.checkVisibility();
    expect(isFirstPersonShown()).toBe(false);
    const control = Number.parseFloat(computedAs("min-height", "var(--size-control)"));
    expect(summary.getBoundingClientRect().height).toBeGreaterThanOrEqual(control - 0.5);
    // Its heading beside the marker, on the summary's one line, not under it on a second.
    const heading = summary.querySelector("h2");
    if (heading === null) {
      throw new Error("the summary has no Cast heading");
    }
    const line = heading.getBoundingClientRect();
    expect(summary.getBoundingClientRect().height).toBeLessThan(
      Math.max(control, line.height) * 1.5,
    );
    await click(summary);
    expect(isFirstPersonShown()).toBe(true);
  });
});
