// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's picture of the film in a real browser (cast-frame.tsx): a sheet the browser already holds
 * is drawn in the frame's first drawing, the still never shown for it.
 */

// The fade's length is a token (tokens.css).
import "./tokens.css";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { CastFrame } from "./cast-frame.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import type { ScrubPictures } from "@orpheum/sdk/trickplay";

/** A sheet of 2 × 1 pictures of 4 × 2 pixels, drawn here so that no test reads the network. */
function sheetUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 2;
  canvas.getContext("2d")?.fillRect(0, 0, 8, 2);
  return canvas.toDataURL("image/png");
}

const picturesOf = (url: string): ScrubPictures => ({
  intervalMs: 10_000,
  pictureWidth: 4,
  pictureHeight: 2,
  columns: 2,
  rows: 1,
  pictureCount: 2,
  sheets: [{ index: 0, url }],
});

describe("a cast's picture whose sheet the browser already holds (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  let held: HTMLImageElement | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    held?.remove();
  });

  it("is in the frame's first drawing, the still never drawn", async () => {
    const url = sheetUrl();
    // As the scrub bar's own picture holds it on the film's page.
    held = document.createElement("img");
    held.src = url;
    document.body.append(held);
    await held.decode();
    let stillDrawings = 0;
    function Still(): JSX.Element {
      stillDrawings += 1;
      return <span>still</span>;
    }
    mounted = await mount(
      <CastFrame pictures={picturesOf(url)} positionMs={0} fallback={<Still />} />,
    );
    expect(document.querySelector(".cast-frame-picture--over")).not.toBeNull();
    expect(stillDrawings).toBe(0);
  });

  it("fades the next picture in over the one before it, both in the one place", async () => {
    const url = sheetUrl();
    let showAt: (positionMs: number) => void = () => undefined;
    function Frame(): JSX.Element {
      const [positionMs, setPositionMs] = useState(0);
      showAt = setPositionMs;
      return (
        <CastFrame
          pictures={picturesOf(url)}
          positionMs={positionMs}
          fallback={<span>still</span>}
        />
      );
    }
    mounted = await mount(
      <div style={{ width: "400px", height: "300px" }}>
        <Frame />
      </div>,
    );
    await expect.poll(() => document.querySelector(".cast-frame-picture--over")).not.toBeNull();
    showAt(10_000);
    await expect.poll(() => document.querySelector(".cast-frame-picture--under")).not.toBeNull();
    const over = document.querySelector(".cast-frame-picture--over");
    const under = document.querySelector(".cast-frame-picture--under");
    if (over === null || under === null) {
      throw new Error("the frame draws no picture over the one before it");
    }
    const fade = getComputedStyle(over);
    expect(fade.animationName).toBe("cast-frame-fade");
    expect(fade.animationDuration).toBe("0.32s");
    const overBox = over.getBoundingClientRect();
    const underBox = under.getBoundingClientRect();
    expect(overBox.width).toBeGreaterThan(0);
    expect([overBox.left, overBox.top, overBox.width, overBox.height]).toEqual([
      underBox.left,
      underBox.top,
      underBox.width,
      underBox.height,
    ]);
  });
});
