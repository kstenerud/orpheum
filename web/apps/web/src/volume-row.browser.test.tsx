// SPDX-License-Identifier: MPL-2.0

/**
 * The Voices ↔ Film slider in 🔈's row as a real browser lays it out (volume-row.css, D768 §5): ringed
 * in the focus ring's colour while it is the slider Up and Down move, and not while the film's is;
 * upright, as tall as the film's beside it.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import type { PlayerSound } from "./playback-target.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { VolumeRow, type VolumeRowState } from "./volume-row.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const sound: PlayerSound = {
  volume: 0.4,
  isMuted: false,
  canSetVolume: true,
  setVolume: () => undefined,
  setMuted: () => undefined,
};

/** 🔈's row with the voices' slider, focus at focusedAt: 0 the film's, 1 the voices'. */
async function drawnRow(focusedAt: number): Promise<{
  readonly film: HTMLElement;
  readonly voices: HTMLElement;
}> {
  const row: VolumeRowState = {
    focusedAt,
    setFocusedAt: () => undefined,
    hasVoices: true,
    oneControl: { up: () => undefined, down: () => undefined, across: () => false },
  };
  mounted = await mount(withServices(<VolumeRow sound={sound} row={row} />));
  const film = mounted.container.querySelector<HTMLElement>(".volume-row__film");
  const voices = mounted.container.querySelector<HTMLElement>(".volume-row__voices");
  if (film === null || voices === null) {
    throw new Error("the row's two sliders are not drawn");
  }
  return { film, voices };
}

describe("the Voices ↔ Film slider in 🔈's row (D768 §5)", () => {
  it("is ringed in the focus ring's colour while Up and Down move it", async () => {
    const { voices } = await drawnRow(1);
    const ring = getComputedStyle(voices);
    expect(ring.outlineStyle).toBe("solid");
    expect(Number.parseFloat(ring.outlineWidth)).toBeGreaterThan(0);
    expect(ring.outlineColor).toBe(computedAs("color", "var(--focus-ring-outer-color)"));
  });

  it("is not ringed while the film's slider is the one they move", async () => {
    const { voices } = await drawnRow(0);
    expect(getComputedStyle(voices).outlineStyle).toBe("none");
  });

  it("stands upright beside the film's, as tall as its slider", async () => {
    const { film, voices } = await drawnRow(0);
    const filmRange = film.querySelector("input[type=range]")?.getBoundingClientRect();
    const voicesRange = voices.querySelector("input[type=range]")?.getBoundingClientRect();
    expect(voicesRange?.height).toBeGreaterThan(voicesRange?.width ?? Number.POSITIVE_INFINITY);
    expect(voicesRange?.height).toBe(filmRange?.height);
    expect(voices.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      film.getBoundingClientRect().right,
    );
  });
});
