// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fillsWindowClass } from "./film-fullscreen.ts";
import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TogetherPanel } from "./together-over-the-film.tsx";

/** A Fire TV's browser, which a television's player answers to. */
const silk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/**
 * The bar's chips over the film (D753, R13): where the film plays and who watches, in place of the
 * Cast and Watch Together signs the overlay drew (D538 §7, struck), the same chips the bar along the
 * bottom draws; off a television at the end of the buttons row before full screen, in full screen and
 * in a window with no bar under the page (D913 §2), the bar carrying them where one is drawn (R13); on
 * one in the top row after ←, which the d-pad reaches (D752 §14).
 */
describe("the player's overlay's pill over the film", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    vi.restoreAllMocks();
    mounted?.unmount();
    mounted = undefined;
  });

  /**
   * Draws the overlay over a stage filling the window, as full screen, or in the page; given
   * isBarDrawn, with the bar drawn under the page.
   */
  async function drawn(isFullScreen = true, isBarDrawn = false): Promise<void> {
    const video = document.createElement("video");
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <NowPlayingBarDrawnContext value={isBarDrawn}>
          <div
            className={
              isFullScreen ? `film-player__stage ${fillsWindowClass}` : "film-player__stage"
            }
          >
            <PlayerOverlay
              videoRef={videoRef}
              readLinkKbps={() => undefined}
              failure={undefined}
              offer={undefined}
              moves={undefined}
            />
          </div>
        </NowPlayingBarDrawnContext>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
  }

  /** The labels of what the buttons row's trailing part holds to press, in order. */
  function trailingLabels(): (string | null)[] {
    const trailing = mounted?.container.querySelector(
      ".player-overlay__buttons .player-controls__trailing",
    );
    return [...(trailing?.querySelectorAll(":is(button, [role=button])") ?? [])].map((button) =>
      button.getAttribute("aria-label"),
    );
  }

  // D772 §4: the bar's one pill (D766 §B9), not its two chips of before.
  it("draws the bar's one pill after the menus, before full screen, in full screen", async () => {
    await drawn();
    const labels = trailingLabels();
    const pill = labels.findIndex((label) => label?.startsWith("Playing and watching: ") === true);
    expect(pill).not.toBe(-1);
    expect(labels[pill + 1]).toBe("Full screen");
    expect(labels.filter((label) => /^(Playing on|Watching with): /.test(label ?? ""))).toEqual([]);
  });

  // R13, D752 §2: in the window a bar along the bottom carries the pill, so the overlay draws none;
  // with no bar, as on every Play page, the overlay carries it as in full screen (D913 §2).
  it("draws no pill out of full screen where a bar is drawn under the page, the bar carrying it, and draws it where none is (D913 §2)", async () => {
    const pills = (): (string | null)[] =>
      trailingLabels().filter((label) => label?.startsWith("Playing and watching: ") === true);
    await drawn(false, true);
    expect(pills()).toEqual([]);
    expect(trailingLabels()).toContain("Full screen");
    mounted?.unmount();
    await drawn(false, false);
    expect(pills()).toHaveLength(1);
    expect(trailingLabels()).toContain("Full screen");
  });

  // D753: the signs are struck, the chips saying what they said.
  it("draws neither Cast's sign nor Watch Together's, a session's panel drawn or not", async () => {
    await drawn();
    const panel = await mount(<TogetherPanel>{null}</TogetherPanel>);
    try {
      expect(mounted?.container.querySelector('[aria-label="Play on"]')).toBeNull();
      expect(trailingLabels()).not.toContain("Watch Together is on: its controls");
      expect(mounted?.container.querySelector(".player-overlay__cast")).toBeNull();
    } finally {
      panel.unmount();
    }
  });

  // D740's two groups (board 22): the film's controls, then a line, then where and with whom.
  it("parts the film's menus from the chips and full screen by a line", async () => {
    await drawn();
    const trailing = mounted?.container.querySelector(
      ".player-overlay__buttons .player-controls__trailing",
    );
    const parts = [
      ...(trailing?.querySelectorAll(":is(button, [role=button], .player-controls__divider)") ??
        []),
    ].map((part) => part.getAttribute("aria-label") ?? "line");
    // No film's tracks are given here, so the film's group ends at 🔊.
    expect(parts.slice(parts.indexOf("line") - 1, parts.indexOf("line") + 1)).toEqual([
      "Sound",
      "line",
    ]);
    expect(parts.filter((part) => part === "line")).toHaveLength(1);
  });

  // D792, amending D752 §14: a television's player is drawn as full screen is, the pill in the
  // buttons row, where the d-pad reaches it, and none in the top row.
  it("draws the pill in the buttons row on a television, none in the top row (D792)", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
    await drawn();
    const top = mounted?.container.querySelector(".player-overlay__top .player-overlay__heading");
    expect(top?.querySelector('.session-chip[aria-label^="Playing and watching: "]')).toBeNull();
    expect(
      trailingLabels().filter((label) => label?.startsWith("Playing and watching: ") === true),
    ).toHaveLength(1);
  });
});
