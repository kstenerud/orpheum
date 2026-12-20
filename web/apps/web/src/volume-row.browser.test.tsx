// SPDX-License-Identifier: MPL-2.0

/**
 * A person's slider in a row of volumes as a real browser lays it out (volume-row.css): their chip at
 * its foot drawn as a chip is anywhere (person-chip.css, D740 §2), not shrunk on a disc of its own;
 * and the focused one ringed in their colour, or in the focus ring's own where they have none yet.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { feedSession } from "./session-store.ts";
import type { VoiceInUse } from "./use-voice.ts";
import { RemoteVolumeRow } from "./volume-row.tsx";

const voiceCredential = "volume-row-browser-test";

let mounted: Mounted | undefined;
let detach: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  detach?.();
  detach = undefined;
});

/** A session's voice with one other in it, Dan. */
function voiceWithDan(): VoiceInUse {
  return {
    credential: voiceCredential,
    voice: { setPartnerGain: () => undefined } as unknown as TogetherVoice,
    snapshot: {
      status: "off",
      partners: [{ memberId: 2, name: "Dan" }],
      partnerGains: {},
    } as unknown as VoiceSnapshot,
    tap: { isWaiting: false, play: () => undefined },
  };
}

/** The session's store told Dan joined second, which gives him his colour (D740 §2). */
function danInTheRoster(): void {
  const snapshot = {
    status: "connected",
    memberId: 1,
    isHost: true,
    roster: [
      { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
      { id: 2, name: "Dan", joinOrder: 1, isHost: false, devices: [] },
    ],
  } as unknown as TogetherSnapshot;
  detach = feedSession(voiceCredential, {
    subscribe: () => () => undefined,
    snapshot: () => snapshot,
  });
}

/**
 * The row drawn with Dan's slider; where isDanColoured, the store fed after the mount (which forgets
 * the store's sessions as a page loaded anew) and his slider coloured from it.
 */
async function drawnRow(isDanColoured: boolean): Promise<Mounted> {
  const on = await mount(withServices(<RemoteVolumeRow voice={voiceWithDan()} />));
  mounted = on;
  if (isDanColoured) {
    danInTheRoster();
    await settleUntil(
      () => on.container.querySelector(".volume-row__person[data-colour]") !== null,
    );
  }
  return on;
}

/** Dan's slider, focused as a key's Tab would. */
async function focusedSlider(isDanColoured: boolean): Promise<HTMLElement> {
  const on = await drawnRow(isDanColoured);
  const slider = on.container.querySelector<HTMLElement>(".volume-row__person");
  const range = slider?.querySelector<HTMLElement>("input, [tabindex]");
  if (slider === null || range === null || range === undefined) {
    throw new Error("no slider drawn for Dan");
  }
  await act(async () => {
    range.focus();
    await Promise.resolve();
  });
  expect(slider.hasAttribute("data-focused")).toBe(true);
  return slider;
}

describe("a person's slider in a row of volumes (D740 §2)", () => {
  it("draws their chip at its foot at a chip's own size, on no disc of its own", async () => {
    const on = await drawnRow(true);
    const foot = on.container.querySelector(".volume-row__person .volume-row__mark");
    const chip = foot?.querySelector(".person-chip");
    if (foot === null || chip === null || chip === undefined) {
      throw new Error("no chip drawn at Dan's slider's foot");
    }
    const side = Number.parseFloat(computedAs("width", "1.625rem"));
    const drawn = chip.getBoundingClientRect();
    expect([drawn.width, drawn.height]).toEqual([side, side]);
    expect(getComputedStyle(chip).backgroundColor).toBe(
      computedAs("background-color", "var(--color-person-2)"),
    );
    expect(getComputedStyle(foot).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("rings the focused one in their colour", async () => {
    const slider = await focusedSlider(true);
    const ring = getComputedStyle(slider);
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineColor).toBe(computedAs("color", "var(--color-person-2)"));
  });

  it("rings the focused one in the focus ring's colour while the session has given them none", async () => {
    const slider = await focusedSlider(false);
    const ring = getComputedStyle(slider);
    expect(ring.outlineStyle).toBe("solid");
    expect(Number.parseFloat(ring.outlineWidth)).toBeGreaterThan(0);
    expect(ring.outlineColor).toBe(computedAs("color", "var(--focus-ring-outer-color)"));
  });
});
