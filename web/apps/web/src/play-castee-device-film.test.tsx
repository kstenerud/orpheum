// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { readDeviceFilm } from "./device-film.ts";
import { CasteePlay } from "./play-castee.tsx";
import { usePlayWayBack, type PlayWayBack } from "./play-way-back.ts";
import { castingRemote, heldUpright } from "./test-castee.tsx";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";

describe("the cast's remote puts its film in the bar (D787 §1)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("makes the film it casts this device's, as the player does the film it plays", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    expect(readDeviceFilm()).toBeUndefined();
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    await settleUntil(() => readDeviceFilm() !== undefined);
    expect(readDeviceFilm()).toMatchObject({ fileId: 4, itemId: 2 });
  });

  // The owner, 2026-12-23: the bar's poster on the cast's page went back, to Home, not to the film.
  it("hands the bar its way back, the poster the title's page, as the player does (D789)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    let held: PlayWayBack | undefined;
    function BarsWayBack(): null {
      held = usePlayWayBack(4);
      return null;
    }
    const bar = await mount(<BarsWayBack />);
    try {
      const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
      mounted = drawn.mounted;
      await settleUntil(() => held?.info !== undefined);
      expect(held?.info).toEqual({ screen: "title", itemId: 2 });
    } finally {
      bar.unmount();
    }
  });
});
