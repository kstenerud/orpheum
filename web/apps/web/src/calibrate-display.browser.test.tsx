// SPDX-License-Identifier: MPL-2.0

/**
 * Calibrate display laid out by a real browser, at the 960 by 540 page Silk gives a Fire TV: the
 * two buttons at each edge stand far enough apart that the focus ring on one never rides over the
 * other, and each arrow from each button goes where the owner said (the owner, Fire TV, 2026-12-24).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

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
  vi.restoreAllMocks();
});

/** Each button's short name, by what it says. */
const shortNames: ReadonlyMap<string, string> = new Map([
  ["Move the top edge up", "top-up"],
  ["Move the top edge down", "top-down"],
  ["Move the left edge left", "left-left"],
  ["Move the left edge right", "left-right"],
  ["Move the right edge left", "right-left"],
  ["Move the right edge right", "right-right"],
  ["Move the bottom edge up", "bottom-up"],
  ["Move the bottom edge down", "bottom-down"],
  ["Accept", "accept"],
  ["Default", "default"],
  ["Cancel", "cancel"],
  ["Full screen", "full-screen"],
  ["Back", "back"],
]);

/**
 * Where each arrow goes from each button in full screen, Up, Down, Left, Right, written from the
 * owner's words (2026-12-24): the top's and the bottom's pairs go into the middle at its centre; the
 * far left goes to the left of the three in the middle, the far right to the right of them; Up or
 * Down from anything in the middle goes to the top pair or the bottom pair. "-" stays.
 */
const inFullScreen = [
  "top-up: - top-down left-right right-left",
  "top-down: top-up default left-right right-left",
  "left-left: top-down bottom-up - left-right",
  "left-right: top-down bottom-up left-left accept",
  "right-left: top-down bottom-up cancel right-right",
  "right-right: top-down bottom-up right-left -",
  "bottom-up: default bottom-down left-right right-left",
  "bottom-down: bottom-up - left-right right-left",
  "accept: top-down bottom-up left-right default",
  "default: top-down bottom-up accept cancel",
  "cancel: top-down bottom-up default right-left",
];

/** Out of full screen the page holds Full screen and Back alone, side by side (the owner, 2026-12-24). */
const outOfFullScreen = ["full-screen: - - - back", "back: - - full-screen -"];

/** Makes the page full screen as the browser reports it. */
function inFullScreenNow(): void {
  vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(
    () => document.documentElement,
  );
}

/** The page's buttons, each with where each arrow from it goes, as inFullScreen writes them. */
async function arrowsFromEach(buttons: readonly HTMLElement[]): Promise<string[]> {
  const lines: string[] = [];
  for (const from of buttons) {
    const reached: string[] = [];
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      from.focus();
      await userEvent.keyboard(`{${key}}`);
      const to = document.activeElement;
      reached.push(to === from ? "-" : shortNameOf(to));
    }
    lines.push(`${shortNameOf(from)}: ${reached.join(" ")}`);
  }
  return lines;
}

/** A button's short name (shortNames). */
function shortNameOf(element: Element | null): string {
  const says = element?.getAttribute("aria-label") ?? element?.textContent ?? "";
  return shortNames.get(says) ?? `"${says}"`;
}

/** Draws the page on a television's 960 by 540, its buttons in the page's order. */
async function drawn(): Promise<HTMLElement[]> {
  await page.viewport(960, 540);
  const services = testServices("token", "/this-device");
  services.navigation.go({ screen: "calibrate-display" });
  mounted = await mount(withInputLayer(<CalibrateDisplay />, services));
  return [...mounted.container.querySelectorAll<HTMLElement>('[role="button"]')];
}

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
    inFullScreenNow();
    await drawn();
    if (mounted === undefined) {
      throw new Error("the page is not drawn");
    }
    const pairs = [...mounted.container.querySelectorAll(".calibrate-display__steps")];
    expect(pairs).toHaveLength(4);
    const room = ringRoom();
    expect(room).toBeGreaterThan(0);
    for (const pair of pairs) {
      expect(spaceBetween(pair), pair.className).toBeGreaterThan(2 * room);
    }
  });

  it("sends each arrow from each button where the owner said, in full screen", async () => {
    inFullScreenNow();
    const lines = await arrowsFromEach(await drawn());
    expect([...lines].sort()).toEqual([...inFullScreen].sort());
  });

  // Full screen pressed, its button goes with the note and focus is on nothing; the whole page full
  // screen, the body is inside the focus region, and an arrow found no way from it (staging, 2026-12-24).
  it("in full screen with focus on nothing, takes the first arrow to Accept", async () => {
    inFullScreenNow();
    await drawn();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    await userEvent.keyboard("{ArrowDown}");
    expect(shortNameOf(document.activeElement)).toBe("accept");
  });

  it("out of full screen, moves between Full screen and Back alone", async () => {
    const lines = await arrowsFromEach(await drawn());
    expect([...lines].sort()).toEqual([...outOfFullScreen].sort());
  });
});
