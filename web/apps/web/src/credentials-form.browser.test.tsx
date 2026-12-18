// SPDX-License-Identifier: MPL-2.0

/**
 * The way-in page's notice as a real browser lays it out (credentials-form.css): a sign above its
 * heading in a dashed ring, what it tells of no longer able to be (the playback batch's board 39).
 */

import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CredentialsNotice } from "./credentials-form.tsx";
import { TogetherIcon } from "./icons.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";

/** How far layout's rounding may put a box. */
const roundingPx = 1;

/** Where selector's element is drawn; it fails the test when there is none. */
function boxOf(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`nothing drawn is ${selector}`);
  }
  return element.getBoundingClientRect();
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("a notice's sign (board 39)", () => {
  it("stands above the heading in a dashed ring, its icon in the ring's middle", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      <CredentialsNotice heading="This invite can't be used any more" sign={<TogetherIcon />}>
        <p>Ask for a new one.</p>
      </CredentialsNotice>,
    );
    const ring = boxOf(".credentials-form__sign");
    const icon = boxOf(".credentials-form__sign svg");
    const heading = boxOf("h1");
    const side = Number.parseFloat(computedAs("width", "3.5rem"));
    expect([Math.round(ring.width), Math.round(ring.height)]).toEqual([side, side]);
    expect(ring.bottom).toBeLessThanOrEqual(heading.top + roundingPx);
    const drawn = getComputedStyle(
      document.querySelector(".credentials-form__sign") ?? document.body,
    );
    expect(drawn.borderTopStyle).toBe("dashed");
    expect(drawn.borderTopColor).toBe(computedAs("color", "var(--color-border)"));
    expect(Number.parseFloat(drawn.borderTopLeftRadius)).toBeGreaterThanOrEqual(side / 2);
    expect(icon.width).toBeGreaterThan(0);
    expect(icon.width).toBeLessThan(ring.width);
    expect(Math.abs(icon.left + icon.width / 2 - (ring.left + ring.width / 2))).toBeLessThanOrEqual(
      roundingPx,
    );
    expect(Math.abs(icon.top + icon.height / 2 - (ring.top + ring.height / 2))).toBeLessThanOrEqual(
      roundingPx,
    );
  });
});
