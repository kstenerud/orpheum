// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { fillsWindowClass } from "./film-fullscreen.ts";
import { overlayUpClass } from "./overlay-up.ts";
import { PlayUpwardContext } from "./play-upward.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { playingVideo } from "./test-overlay.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The overlay over a playing video, on a stage filling the window (isFullScreen) or not. */
async function overlayOn(isFullScreen: boolean): Promise<Mounted> {
  const videoRef = createRef<HTMLVideoElement>();
  Reflect.set(videoRef, "current", playingVideo());
  return await mount(
    withInputLayer(
      <PlayUpwardContext
        value={{
          crumbs: [{ label: "Film", to: { screen: "home" }, isIt: () => false }],
          here: "Playing",
        }}
      >
        <div
          className={isFullScreen ? `film-player__stage ${fillsWindowClass}` : "film-player__stage"}
        >
          <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </div>
      </PlayUpwardContext>,
    ),
  );
}

// D787, P4, P6–P8: off a television the overlay's ← is full screen's alone, at its bottom, with the
// mark by which Up next hears a press on it to put itself away (up-next-offer.ts).
describe("the overlay's way back on a computer (D787, P4, P6–P8)", () => {
  it("draws its ← in the bottom rows in full screen, marked for Up next, and none in a window", async () => {
    for (const isFullScreen of [true, false]) {
      mounted = await overlayOn(isFullScreen);
      const ups = [...mounted.container.querySelectorAll(`.${overlayUpClass}`)];
      // Where in the bottom rows it stands is the page's measure, which happy-dom has none of: the
      // browser tests read it (player-overlay-layout.browser.test.tsx).
      expect(
        ups.map((up) => up.closest(".player-overlay__buttons, .player-overlay__scrub") !== null),
      ).toEqual(isFullScreen ? [true] : []);
      mounted.unmount();
      mounted = undefined;
    }
  });
});
