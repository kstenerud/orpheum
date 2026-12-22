// SPDX-License-Identifier: MPL-2.0

/**
 * The scrub bar's time under a mouse's pointer as a real browser lays it out (timeline.css): above
 * the slider, so the pointer does not hide it, and centred on the pointer (the UI revamp's first
 * wave, item 10).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { TargetTimeline } from "./target-timeline.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { Timeline } from "./timeline.tsx";

/** How far layout's rounding may put a box, in px. */
const roundingPx = 2;

describe("the time under a mouse's pointer on the scrub bar", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("stands above the slider, centred where the pointer is", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      <div style={{ padding: "4rem 2rem", width: "40rem" }}>
        <Timeline label="Where" positionMs={0} durationMs={600_000} onSeek={() => undefined} />
      </div>,
    );
    const range = mounted.container.querySelector<HTMLInputElement>(".timeline__range");
    if (range === null) {
      throw new Error("no slider drawn");
    }
    const slider = range.getBoundingClientRect();
    const pointerX = slider.width / 4;
    await userEvent.hover(range, { position: { x: pointerX, y: slider.height / 2 } });
    const pointed = (): HTMLElement | null =>
      mounted?.container.querySelector<HTMLElement>(".timeline__pointed") ?? null;
    await expect.poll(() => pointed() !== null).toBe(true);
    const label = pointed()?.getBoundingClientRect() ?? new DOMRect();
    expect(label.bottom).toBeLessThanOrEqual(slider.top + roundingPx);
    expect(Math.abs(label.left + label.width / 2 - (slider.left + pointerX))).toBeLessThan(
      label.width / 4,
    );
  });
});

describe("the scrub bar's focus (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // The ring every control has was a rectangle the screen's width across the film; a ring drawn by
  // the track to fit one browser's own thumb sat off another's. The slider is drawn by the page, so
  // the ring is its thumb's own.
  it("is its thumb's, the slider drawn by the page, with no ring round its whole box", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      <div style={{ padding: "4rem 2rem", width: "40rem" }}>
        <Timeline
          label="Where"
          positionMs={150_000}
          durationMs={600_000}
          onSeek={() => undefined}
        />
      </div>,
    );
    const range = mounted.container.querySelector<HTMLInputElement>(".timeline__range");
    const track = mounted.container.querySelector<HTMLElement>(".timeline__track");
    if (range === null || track === null) {
      throw new Error("no slider drawn");
    }
    // A browser whose frame has not the keyboard yet spends its first Tab on taking it.
    await userEvent.tab();
    if (document.activeElement !== range) {
      await userEvent.tab();
    }
    expect(document.activeElement).toBe(range);
    expect(range.matches(":focus-visible")).toBe(true);
    expect(getComputedStyle(range).boxShadow).toBe("none");
    expect(getComputedStyle(range).appearance).toBe("none");
    expect(getComputedStyle(track, "::after").content).toBe("none");
    // The line is filled to the thumb's centre: a quarter along, a quarter of the way between the
    // thumb's two end places.
    expect(getComputedStyle(track).getPropertyValue("--timeline-along")).toBe("0.25");
    // The slider fills its track's height, so nothing placed by the track sits off it.
    expect(
      Math.abs(track.getBoundingClientRect().height - range.getBoundingClientRect().height),
    ).toBeLessThan(roundingPx);
  });
});

/**
 * The most pixels drawn one above another in any column of element's screenshot, against its
 * top-left pixel's colour, the ground: how tall what the slider draws stands, its knob or its line.
 */
async function tallestDrawn(element: Element): Promise<number> {
  const png = await page.screenshot({ element, save: false });
  const bytes = Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("no canvas to read the screenshot on");
  }
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  const isGround = (at: number): boolean =>
    [0, 1, 2].every((channel) => Math.abs((data[at + channel] ?? 0) - (data[channel] ?? 0)) < 24);
  let tallest = 0;
  for (let x = 0; x < image.width; x += 1) {
    let drawn = 0;
    for (let y = 0; y < image.height; y += 1) {
      drawn += isGround((y * image.width + x) * 4) ? 0 : 1;
    }
    tallest = Math.max(tallest, drawn);
  }
  // In CSS pixels, whatever the screen's pixel ratio.
  return (tallest * element.getBoundingClientRect().height) / image.height;
}

describe("the scrub bar where its viewer may not seek (D740's slice 8)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("draws the line alone, no knob standing above it, where a seekable one has its knob", async () => {
    await page.viewport(1280, 800);
    const drawnTall = async (hasKnob: boolean): Promise<number> => {
      mounted?.unmount();
      mounted = await mount(
        <div style={{ padding: "4rem 2rem", width: "40rem" }}>
          <Timeline
            label="Where"
            positionMs={300_000}
            durationMs={600_000}
            hasKnob={hasKnob}
            onSeek={() => undefined}
          />
        </div>,
      );
      const track = mounted.container.querySelector(".timeline__track");
      if (track === null) {
        throw new Error("no slider drawn");
      }
      return await tallestDrawn(track);
    };
    // The line's thickness, --timeline-line: a quarter of the root's font.
    const line = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 4;
    const knobbed = await drawnTall(true);
    const knobless = await drawnTall(false);
    expect(knobbed).toBeGreaterThan(line * 3);
    expect(knobless).toBeGreaterThan(0);
    expect(knobless).toBeLessThanOrEqual(line + roundingPx);
  });
});

// P10: where no bar says it, when the film ends stands in the times' one line, with no hover or focus.
describe("when the film ends, by the overlay's times (P10)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.restoreAllMocks();
  });

  it("shows on a television in the times' one line, with nothing focused or pointed at", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    const film = {
      positionMs: 60_000,
      durationMs: 600_000,
      isPaused: true,
      isReady: true,
      playOrPause: () => undefined,
      seekTo: () => undefined,
    };
    mounted = await mount(
      <div style={{ position: "relative", padding: "4rem 2rem", width: "40rem" }}>
        <TargetTimeline target={film} timesClassName="x" />
      </div>,
    );
    const ends = mounted.container.querySelector(".timeline__ends");
    const times = mounted.container.querySelector<HTMLElement>(".timeline__times--under");
    expect(ends?.textContent).toMatch(/^ · Ends /u);
    expect(ends?.checkVisibility()).toBe(true);
    // One line: the times' box is one line high, Ends inside it.
    const fontPx = Number.parseFloat(getComputedStyle(times ?? document.body).fontSize);
    expect(times?.getBoundingClientRect().height).toBeLessThan(fontPx * 1.5);
  });
});
