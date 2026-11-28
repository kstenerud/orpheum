// SPDX-License-Identifier: MPL-2.0

/**
 * The player's stage as a real browser lays it out, with the stylesheets in the order the app loads
 * them: the overlay's, then the film player's, whose rule for the stage came later and won.
 */

import "./tokens.css";
import "./base.css";
import "./player-overlay.css";
import "./film-player.css";

import { describe, expect, it } from "vitest";

import { mount } from "./test-dom.tsx";

/** A picture four times as tall as it is wide: a video takes its shape from its poster, unplayed. */
const tallPoster =
  "data:image/svg+xml," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="400"/>');

describe("the player's stage, laid out by a real browser", () => {
  // The owner, 2026-11-03: in a browser already full screen, which refuses the player's own, a
  // 4:3 film of theirs lost its top and bottom: the stage meant to fill the window
  // stayed in the page, and the film was as tall as its width made it. A film taller than the
  // window's shape stands for it here, whatever the window's size.
  it("fills the window with a stage where full screen was refused, the whole film inside it", async () => {
    const mounted = await mount(
      <main style={{ paddingTop: "200px" }}>
        <div className="film-player__stage film-player__stage--fills-window">
          <video className="film-player__video" poster={tallPoster}>
            <track kind="captions" />
          </video>
        </div>
      </main>,
    );
    try {
      const stage = mounted.container.querySelector<HTMLElement>(".film-player__stage");
      const video = mounted.container.querySelector<HTMLVideoElement>("video");
      if (stage === null || video === null) {
        throw new Error("no stage drawn");
      }
      await expect.poll(() => video.getBoundingClientRect().height).toBeGreaterThan(0);
      expect(getComputedStyle(stage).position).toBe("fixed");
      const box = stage.getBoundingClientRect();
      expect(box.top).toBe(0);
      expect(box.height).toBe(window.innerHeight);
      const film = video.getBoundingClientRect();
      expect(film.top).toBeGreaterThanOrEqual(0);
      expect(film.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(getComputedStyle(video).objectFit).toBe("contain");
    } finally {
      mounted.unmount();
    }
  });

  // The owner, 2026-11-14: Chrome on an Android phone drew the film black, a line of it left, as soon
  // as a subtitle came up with the overlay hidden; the subtitles' canvas at opacity 0.99 keeps the
  // picture, at 1 it is lost (VQ319 confirms it on the phone).
  it("draws JASSUB's subtitles a little short of opaque over the film", async () => {
    const mounted = await mount(
      <div className="film-player__stage">
        <video className="film-player__video">
          <track kind="captions" />
        </video>
        <canvas className="JASSUB" />
      </div>,
    );
    try {
      const subtitles = mounted.container.querySelector<HTMLCanvasElement>(".JASSUB");
      if (subtitles === null) {
        throw new Error("no subtitles drawn");
      }
      const opacity = Number(getComputedStyle(subtitles).opacity);
      expect(opacity).toBeLessThan(1);
      expect(opacity).toBeGreaterThanOrEqual(0.99);
    } finally {
      mounted.unmount();
    }
  });

  // The late-redraws audit, 2026-11-28: a video is 300 × 150 until its metadata, so the stage drew at
  // 2:1 and changed height as the film's size arrived, the controls and the lines under it moving.
  // A video with a picture of its own (its poster, four times as tall as wide) stands for the film
  // once its size is known: the stage is the same box with it as without, the empty stage's.
  it("lays the stage out at the empty stage's ratio before the film's size is known and after", async () => {
    const mounted = await mount(
      <div style={{ width: "640px" }}>
        <div className="film-player__stage film-player__stage--empty" />
        <div className="film-player__stage">
          <video className="film-player__video">
            <track kind="captions" />
          </video>
        </div>
        <div className="film-player__stage">
          <video className="film-player__video" poster={tallPoster}>
            <track kind="captions" />
          </video>
        </div>
      </div>,
    );
    try {
      const [empty, unknown, known] = [
        ...mounted.container.querySelectorAll<HTMLElement>(".film-player__stage"),
      ].map((stage) => stage.getBoundingClientRect());
      if (empty === undefined || unknown === undefined || known === undefined) {
        throw new Error("no stages drawn");
      }
      expect(empty.width).toBe(640);
      expect(empty.height).toBe(360);
      expect(unknown.height).toBe(empty.height);
      // The poster is read after the first frame; the box must not move once it is.
      await new Promise((resolve) => setTimeout(resolve, 200));
      const settled = mounted.container
        .querySelectorAll<HTMLElement>(".film-player__stage")[2]
        ?.getBoundingClientRect();
      expect(settled?.height).toBe(empty.height);
      expect(known.height).toBe(empty.height);
    } finally {
      mounted.unmount();
    }
  });
});
