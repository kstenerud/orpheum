// SPDX-License-Identifier: MPL-2.0

/**
 * Calibrate display laid out by a real browser, at the 960 by 540 page Silk gives a Fire TV: the
 * two buttons at each edge stand far enough apart that the focus ring on one never rides over the
 * other (the owner, Fire TV, 2026-12-24).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { CalibrateDisplay } from "./calibrate-display.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { onTelevision } from "./test-television.ts";

onTelevision({ vi, beforeEach, afterEach });

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** How far the focus ring stands outside its element, in pixels (tokens.css's --focus-ring-room). */
function ringRoom(): number {
  const probe = document.createElement("div");
  probe.style.width = "var(--focus-ring-room)";
  document.body.append(probe);
  const room = probe.getBoundingClientRect().width;
  probe.remove();
  return room;
}

/** The space between a pair's two buttons, along the way the pair is laid out. */
function spaceBetween(pair: Element): number {
  const [first, second] = [...pair.children].map((button) => button.getBoundingClientRect());
  if (first === undefined || second === undefined) {
    return Number.NaN;
  }
  return Math.max(second.left - first.right, second.top - first.bottom);
}

describe("Calibrate display on a television's page", () => {
  it("keeps each edge's two buttons two focus rings apart, so one ring never covers the other", async () => {
    await page.viewport(960, 540);
    const services = testServices("token", "/this-device");
    services.navigation.go({ screen: "calibrate-display" });
    mounted = await mount(withInputLayer(<CalibrateDisplay />, services));
    const pairs = [...mounted.container.querySelectorAll(".calibrate-display__steps")];
    expect(pairs).toHaveLength(4);
    const room = ringRoom();
    expect(room).toBeGreaterThan(0);
    for (const pair of pairs) {
      expect(spaceBetween(pair), pair.className).toBeGreaterThan(2 * room);
    }
  });
});
