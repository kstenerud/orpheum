// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { partnerGainMost } from "@orpheum/sdk/together-voice-gain";
import { afterEach, describe, expect, it } from "vitest";

import { filmVolume } from "./film-volume.ts";
import {
  balancedVoicesGain,
  forgetVoicesBalanceRead,
  setVoicesBalance,
  voicesBalance,
  voicesBalanceKey,
  voicesGainAt,
} from "./voices-balance.ts";

afterEach(() => {
  window.localStorage.clear();
  forgetVoicesBalanceRead();
});

describe("the Voices ↔ Film balance on a device (D768)", () => {
  it("silences the voices at the Film end, plays them as they arrive at the middle, and at their loudest at the Voices end (D768 §2)", () => {
    expect(voicesGainAt(0)).toBe(0);
    expect(voicesGainAt(0.25)).toBe(0.5);
    expect(voicesGainAt(0.5)).toBe(1);
    expect(voicesGainAt(0.75)).toBe((1 + partnerGainMost) / 2);
    expect(voicesGainAt(1)).toBe(partnerGainMost);
  });

  it("scales the voices and never the film (D768 §2)", () => {
    setVoicesBalance(0);
    expect(balancedVoicesGain.read()).toBe(0);
    setVoicesBalance(1);
    expect(balancedVoicesGain.read()).toBe(partnerGainMost);
    expect(filmVolume()).toBe(1);
  });

  it("tells whoever follows it of each change, and no more after they stop", () => {
    let told = 0;
    const stop = balancedVoicesGain.subscribe(() => {
      told += 1;
    });
    setVoicesBalance(0.2);
    setVoicesBalance(0.2);
    stop();
    setVoicesBalance(0.9);
    expect(told).toBe(1);
  });

  it("is kept on the device, for the page loaded again (D768 §3)", () => {
    setVoicesBalance(0.3);
    expect(window.localStorage.getItem(voicesBalanceKey)).toBe("0.3");
    forgetVoicesBalanceRead(); // the page loaded again
    expect(voicesBalance()).toBe(0.3);
  });

  it("is at the middle where the browser keeps none, or keeps what is no balance", () => {
    expect(voicesBalance()).toBe(0.5);
    for (const kept of ["loud", "7", "-1", ""]) {
      window.localStorage.setItem(voicesBalanceKey, kept);
      forgetVoicesBalanceRead();
      expect(voicesBalance(), kept).toBe(0.5);
    }
  });
});
