// SPDX-License-Identifier: MPL-2.0

/**
 * A card as a real browser draws it (card.tsx, card.css): on the surface, its padding a named step,
 * its words wrapping inside it however long, and its column a Stack's where it is given a space.
 */

import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it } from "vitest";

import { Card, type CardPadding } from "./card.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

/** Each padding, down and along, in pixels at the browser's 16px rem (tokens.css's space scale). */
const paddingPx: Readonly<
  Record<CardPadding, { readonly block: number; readonly inline: number }>
> = {
  compact: { block: 8, inline: 12 },
  normal: { block: 12, inline: 16 },
  roomy: { block: 16, inline: 16 },
};

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The one card drawn. */
function card(): HTMLElement {
  const drawn = document.querySelector<HTMLElement>(".card");
  if (drawn === null) {
    throw new Error("no card is drawn");
  }
  return drawn;
}

/** The surface's colour, as the browser computes it from tokens.css. */
function surfaceColour(): string {
  const probe = document.createElement("div");
  probe.style.background = "var(--color-surface)";
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

describe("a card (the client audit's §4.2, D895)", () => {
  for (const [padding, px] of Object.entries(paddingPx)) {
    it(`is drawn on the surface with the card's corners, ${padding} padding ${String(px.block)}px down and ${String(px.inline)}px along`, async () => {
      mounted = await mount(
        <Card padding={padding as CardPadding}>
          <span>A job</span>
        </Card>,
      );
      const style = getComputedStyle(card());
      expect(style.backgroundColor).toBe(surfaceColour());
      expect(style.borderTopLeftRadius).toBe("6px");
      expect(style.paddingTop).toBe(`${String(px.block)}px`);
      expect(style.paddingBottom).toBe(`${String(px.block)}px`);
      expect(style.paddingLeft).toBe(`${String(px.inline)}px`);
      expect(style.paddingRight).toBe(`${String(px.inline)}px`);
    });
  }

  it("keeps a word with no break inside it, wrapping it anywhere", async () => {
    mounted = await mount(
      <div style={{ width: 200 }}>
        <Card padding="normal">
          <span data-word>{"/m/".concat("a".repeat(120))}</span>
        </Card>
      </div>,
    );
    const box = card().getBoundingClientRect();
    const word = document.querySelector("[data-word]")?.getBoundingClientRect();
    expect(word).toBeDefined();
    expect(box.width).toBeCloseTo(200, 0);
    expect(word?.right ?? Infinity).toBeLessThanOrEqual(box.right);
  });

  it("sets its children in a column with the gap asked, at their own width where asked to start", async () => {
    mounted = await mount(
      <div style={{ width: 300 }}>
        <Card padding="roomy" space="2" align="start">
          <span data-line="first">First</span>
          <span data-line="second">Second</span>
        </Card>
      </div>,
    );
    const first = document.querySelector('[data-line="first"]')?.getBoundingClientRect();
    const second = document.querySelector('[data-line="second"]')?.getBoundingClientRect();
    if (first === undefined || second === undefined) {
      throw new Error("the lines are not drawn");
    }
    expect(second.top - first.bottom).toBeCloseTo(8, 0);
    expect(second.left).toBeCloseTo(first.left, 0);
    expect(first.width).toBeLessThan(300 - 32);
  });

  it("flows its children as a block's without a space, and is drawn as a list's item where asked", async () => {
    mounted = await mount(
      <ul>
        <Card element="li" padding="compact">
          <span>One</span> <span>Two</span>
        </Card>
      </ul>,
    );
    expect(card().tagName).toBe("LI");
    expect(getComputedStyle(card()).display).toBe("list-item");
  });
});
