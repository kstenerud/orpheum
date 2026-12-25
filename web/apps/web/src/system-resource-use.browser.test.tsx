// SPDX-License-Identifier: MPL-2.0

/**
 * Resource use's chart as a real browser lays it out (K66): the day's CPU line fills its column's
 * width, keeps its drawing's 4:1 shape, and stands as a block with nothing under it before the
 * hours' fold.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import { SystemResourceUse } from "./system-resource-use.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const core = { isNode: false, nodeName: "" };

/** An hour of the server's, `back` hours ago, at `cpuPercent`. */
function hour(back: number, cpuPercent: number): Record<string, unknown> {
  return {
    ...core,
    hourStartAtMs: 1_790_000_000_000 - back * 3_600_000,
    cpuPercent,
    busiestCpuPercent: cpuPercent,
    heldBytes: 150_000_000,
    cacheBytes: 20_000_000,
    peakBytes: 0,
    plays: 0,
    running: {},
  };
}

it("draws the day's CPU line across its column's width, four times as wide as it is tall, the hours' fold straight under it", async () => {
  await page.viewport(1280, 800);
  const services = servedBy({
    "GET /system/resource-use": [
      200,
      {
        summaries: [
          {
            ...core,
            firstMinuteAtMs: 1_790_000_000_000,
            cpuPercent: 20,
            busiestCpuPercent: 40,
            heldBytes: 150_000_000,
            cacheBytes: 20_000_000,
            peakBytes: 0,
          },
        ],
        hours: [hour(0, 20), hour(1, 40), hour(2, 10)],
      },
    ],
  });
  mounted = await mount(
    withServices(
      <div style={{ inlineSize: "600px" }}>
        <SystemResourceUse />
      </div>,
      services,
    ),
  );
  await expect.poll(() => document.querySelector(".resource-use__chart")).not.toBeNull();
  const chart = drawn(document.querySelector(".resource-use__chart"));
  const box = chart.getBoundingClientRect();
  expect(box.width).toBeCloseTo(drawn(chart.parentElement).getBoundingClientRect().width, 0);
  expect(box.width).toBeGreaterThan(400);
  expect(box.width / box.height).toBeCloseTo(4, 1);
  // A block, not a word on a line: the hours' fold starts where the line ends, with no gap kept
  // under it for a line's descenders (8 px in Chromium, 5.5 in Firefox, when it was inline).
  const fold = drawn(chart.nextElementSibling).getBoundingClientRect();
  expect(fold.top - box.bottom).toBeLessThan(1);
});

/** The element, which the page must have drawn. */
function drawn(element: Element | null): Element {
  if (element === null) {
    throw new Error("the page did not draw what the test measures");
  }
  return element;
}
