// SPDX-License-Identifier: MPL-2.0

/**
 * 🔊's volume as a real browser lays it out (volume-row.css, D774 §8): the film's slider and the
 * Voices ↔ Film one lying across, the voices' in line with the film's under it; upright on a guest's
 * page while it casts (RemoteVolumeRow, D768 §5).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { afterEach, describe, expect, it } from "vitest";

import type { PlayerSound } from "./playback-target.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { VoiceInUse } from "./use-voice.ts";
import { RemoteVolumeRow, VolumeEntries } from "./volume-row.tsx";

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

/** A session's voice with one other person in it, so the voices' slider is drawn. */
const voice = {
  credential: "volume-row-browser-test",
  voice: {},
  snapshot: { status: "off", partners: [{ memberId: 2, name: "Dan" }] },
  tap: { isWaiting: false, play: () => undefined },
} as unknown as VoiceInUse & { readonly snapshot: VoiceSnapshot };

/** The range in the element of selector, drawn. */
function rangeIn(selector: string): DOMRect {
  const range = mounted?.container.querySelector(`${selector} input[type=range]`);
  if (range === null || range === undefined) {
    throw new Error(`no slider in ${selector}`);
  }
  return range.getBoundingClientRect();
}

describe("🔊's sliders (D774 §8)", () => {
  it("lie across, the film's and the voices' each wider than tall, the voices' starting where the film's does", async () => {
    mounted = await mount(
      withServices(
        <ul style={{ width: "18rem", padding: 0, listStyle: "none" }}>
          <VolumeEntries sound={sound} voice={voice} />
        </ul>,
      ),
    );
    const film = rangeIn(".volume-row__film");
    const voices = rangeIn(".volume-row__voices");
    expect(film.width).toBeGreaterThan(film.height * 3);
    expect(voices.width).toBeGreaterThan(voices.height * 3);
    expect(voices.top).toBeGreaterThanOrEqual(film.bottom);
    expect(Math.abs(voices.left - film.left)).toBeLessThanOrEqual(1);
  });

  it("stand the voices' upright on a guest's page while it casts (D768 §5)", async () => {
    mounted = await mount(withServices(<RemoteVolumeRow voice={voice} />));
    const voices = rangeIn(".volume-row__voices");
    expect(voices.height).toBeGreaterThan(voices.width);
  });
});
