// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, openedMenu, receiverSays } from "./test-castee.tsx";
import { buttonWithText, click, type Mounted } from "./test-dom.tsx";

/** The receiver's playback: converted at 4 Mb/s over 12, its second sound track, subtitle "s1" on. */
const playback = {
  delivery: "converted",
  playbackId: 30,
  qualityKbps: 4000,
  linkKbps: 12_000,
  sound: { audioStreamId: 2 },
  picture: { subtitleKey: "s1", canPlayOriginal: false },
};

/** Its tracks, as the core sends them once (D905 §1). */
const tracks = {
  type: "tracks",
  tracks: {
    playbackId: 30,
    audioTracks: [
      { streamId: 1, language: "en", kind: "plain" },
      { streamId: 2, language: "fr", kind: "commentary" },
    ],
    subtitles: [{ streamId: 1, language: "en" }],
  },
};

/** The lines of the open For testers dialog, as a person reads them; undefined while it is closed. */
function testersLines(page: Element): string[] | undefined {
  const dialog = page.querySelector('dialog[aria-label="For testers"]');
  return dialog === null
    ? undefined
    : [...dialog.querySelectorAll("p")].map((each) => each.textContent);
}

// The owner, 2026-12-25: For testers on a cast's remote is about the device cast to (D851 §1).
describe("For testers on the cast's remote", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
  });

  it("shows how the receiver plays, its quality and link, and the tracks it plays, from ⚙", async () => {
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    const page = mounted.container;
    await receiverSays(drawn.sockets.session, playback);
    await drawn.sockets.session.say(tracks);
    await openedMenu(page, "Settings");
    await click(buttonWithText(page, "For testers"));
    const lines = testersLines(page);
    expect(lines?.[0]).toBe("How the device cast to plays:");
    expect(lines?.[1]).toMatch(/Converted 4(\.0)? Mb\/s.*12(\.0)? Mb\/s/u);
    expect(lines?.slice(2)).toEqual([
      expect.stringMatching(/^Sound track: .*French/u),
      "Subtitles: English",
    ]);
  });

  it("offers no For testers until the receiver says how it plays", async () => {
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    const page = mounted.container;
    expect(page.querySelector('[aria-haspopup][aria-label="Settings"]')).toBeNull();
    expect(buttonWithText(page, "For testers")).toBeUndefined();
  });
});
