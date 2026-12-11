// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, openedMenu, receiverSays } from "./test-castee.tsx";
import { click, type Mounted } from "./test-dom.tsx";

/** The receiver's sound as it says it: levelling off, no boosted mix, at range. */
function soundAt(soundRange: string | undefined): Readonly<Record<string, unknown>> {
  return {
    isLevellingOn: false,
    audioTracks: [],
    ...(soundRange === undefined ? {} : { soundRange }),
  };
}

/** The entries the open menu shows, as a person sees them. */
function shown(page: Element): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('dialog .list-box [role="button"]')].filter(
    (each) => each.closest("[hidden]") === null,
  );
}

describe("the receiver's dynamic range on the cast's remote (D598 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("is offered in the Sound menu as the receiver says its range, and a range chosen is sent to the receiver", async () => {
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    const page = mounted.container;
    const server = drawn.sockets.session;
    await receiverSays(server, { delivery: "converted", sound: soundAt("full") });
    await openedMenu(page, "Sound");
    await click(shown(page).find((each) => each.textContent === "Dynamic range: Full range›"));
    expect(shown(page).map((each) => each.textContent)).toEqual([
      "‹Dynamic range",
      "Full range",
      "Light compression",
      "Night mode",
    ]);
    await click(shown(page).find((each) => each.textContent === "Night mode"));
    expect(server.heard.filter((each) => each["type"] === "sound")).toEqual([
      { v: 4, type: "sound", sound: { kind: "soundRange", range: "night" } },
    ]);
  });

  it("is not offered where the receiver says no range", async () => {
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    const page = mounted.container;
    await receiverSays(drawn.sockets.session, { delivery: "converted", sound: soundAt(undefined) });
    await openedMenu(page, "Sound");
    expect(shown(page).some((each) => each.textContent.startsWith("Dynamic range"))).toBe(false);
  });
});
