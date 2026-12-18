// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { CastSignOverTheFilmContext } from "./cast-sign-over-the-film.tsx";
import { fillsWindowClass } from "./film-fullscreen.ts";
import { PageHasTopBarContext } from "./page-top-bar.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { castSignOverTheFilm } from "./cast-start-sign.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TogetherPanel } from "./together-over-the-film.tsx";

/**
 * The signs in the overlay's top row, over the film: the film fills the window over the status tray
 * (D418 §1), so what the tray's signs open is opened from over the film too (D422, D423); only
 * while it shows full screen, as the page's top bar, which holds them too, is hidden then (the
 * owner, 2026-11-23).
 */
describe("the player's overlay's signs over the film", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /**
   * Draws the overlay over a stage filling the window, as full screen, or in the page; under a top
   * bar, or in a page with none, as beside the navigation's rail.
   */
  async function drawn(isFullScreen = true, hasTopBar = true): Promise<void> {
    const video = document.createElement("video");
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        // As the signed-in app hands it to the overlay (app.tsx).
        <CastSignOverTheFilmContext value={castSignOverTheFilm}>
          <PageHasTopBarContext value={hasTopBar}>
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
          </PageHasTopBarContext>
        </CastSignOverTheFilmContext>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
  }

  /** The labels of the buttons row's trailing buttons, in order. */
  function trailingLabels(): (string | null)[] {
    const trailing = mounted?.container.querySelector(
      ".player-overlay__buttons .player-controls__trailing",
    );
    return [...(trailing?.querySelectorAll(":is(button, [role=button])") ?? [])].map((button) =>
      button.getAttribute("aria-label"),
    );
  }

  // D538 §7 (the owner, 2026-11-22): the signs leave the top row, so the way up keeps its width,
  // and end the buttons row's menus, before full screen.
  it("draws Cast's sign after the menus in its buttons row, before full screen, over the film", async () => {
    await drawn();
    const labels = trailingLabels();
    const cast = labels.indexOf("Play on");
    expect(cast).not.toBe(-1);
    expect(labels[cast + 1]).toBe("Full screen");
    const top = mounted?.container.querySelector(".player-overlay__top");
    expect(top?.querySelector('[aria-label="Play on"]')).toBeNull();
    const sign = mounted?.container.querySelector('[aria-label="Play on"]');
    expect(sign?.classList.contains("icon-button--over-video")).toBe(true);
    expect(labels).not.toContain("Watch Together is on: its controls");
  });

  it("draws no sign in its buttons row while the film shows in the page, under the top bar's", async () => {
    await drawn(false);
    const labels = trailingLabels();
    expect(labels).toContain("Full screen");
    expect(labels).not.toContain("Play on");
    expect(mounted?.container.querySelector('[aria-label="Play on"]')).toBeNull();
  });

  // D722 §12: a Play page beside the rail draws neither rail nor bar, so nothing else holds them.
  it("draws its signs in the page too where the page has no top bar to hold them", async () => {
    await drawn(false, false);
    const labels = trailingLabels();
    const cast = labels.indexOf("Play on");
    expect(cast).not.toBe(-1);
    expect(labels[cast + 1]).toBe("Full screen");
  });

  // D740's two groups (board 22): the film's controls, then a line, then where and with whom.
  it("parts the film's menus from Watch together, Play on and full screen by a line", async () => {
    await drawn();
    const panel = await mount(<TogetherPanel>{null}</TogetherPanel>);
    try {
      const trailing = mounted?.container.querySelector(
        ".player-overlay__buttons .player-controls__trailing",
      );
      const parts = [
        ...(trailing?.querySelectorAll(":is(button, [role=button], .player-controls__divider)") ??
          []),
      ].map((part) => part.getAttribute("aria-label") ?? "line");
      // No film's tracks are given here, so the film's group ends at 🔈.
      expect(parts.slice(parts.indexOf("line") - 1)).toEqual([
        "Volume",
        "line",
        "Watch Together is on: its controls",
        "Play on",
        "Full screen",
      ]);
      expect(parts.filter((part) => part === "line")).toHaveLength(1);
    } finally {
      panel.unmount();
    }
  });

  it("draws Watch Together's sign just before Cast's while a session's panel is drawn (D423)", async () => {
    await drawn();
    const panel = await mount(<TogetherPanel>{null}</TogetherPanel>);
    try {
      const labels = trailingLabels();
      const cast = labels.indexOf("Play on");
      expect(labels.slice(cast - 1, cast + 1)).toEqual([
        "Watch Together is on: its controls",
        "Play on",
      ]);
    } finally {
      panel.unmount();
    }
  });
});
