// SPDX-License-Identifier: MPL-2.0

/**
 * A receiver's Stop casting here over the film as a real browser lays it out (stop-casting-here.css):
 * the device that cast named before the Pill, its Cast icon beside its words, in the status blue
 * (D740's board 45).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { StopCastingHere } from "./stop-casting-here.tsx";
import { mount, pressToStartTheCast, servedBy, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** How far layout's rounding may put a box. */
const roundingPx = 1;

/** Where element is drawn; it fails the test when there is none. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("the device that cast, named over the film (D740's board 45)", () => {
  it("draws its Cast icon and name on one line, the icon a space before the words, in the status blue and strong", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <StopCastingHere isSenderNamed />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({
      type: "receive",
      receive: {
        castId: 5,
        membershipCredential: "cast",
        fileId: 7,
        itemName: "",
        fromDeviceId: 2,
        fromDeviceName: "Pixel",
      },
    });
    await pressToStartTheCast();
    const from = document.querySelector(".stop-casting-here__from");
    expect(from?.textContent).toBe("From Pixel");
    const icon = boxOf(from?.querySelector("svg"));
    const words = document.createRange();
    words.selectNode(from?.lastChild ?? document.body);
    const line = boxOf(from);
    const text = words.getBoundingClientRect();
    expect(icon.width).toBeGreaterThan(0);
    expect(Math.abs(icon.top + icon.height / 2 - (line.top + line.height / 2))).toBeLessThanOrEqual(
      roundingPx,
    );
    const space = Number.parseFloat(computedAs("width", "var(--space-2)"));
    expect(Math.abs(text.left - icon.right - space)).toBeLessThanOrEqual(roundingPx);
    const drawn = getComputedStyle(from ?? document.body);
    expect([drawn.color, drawn.fontWeight]).toEqual([
      computedAs("color", "var(--color-status)"),
      computedAs("font-weight", "var(--font-weight-strong)"),
    ]);
  });
});
