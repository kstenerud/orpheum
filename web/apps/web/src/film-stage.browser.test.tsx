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

import { FilmStage } from "./film-stage.tsx";
import { FilmShapeContext } from "./film-stage-hooks.ts";
import { measuredAtRest } from "./test-at-rest.ts";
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

  // The owner, 2026-11-28: the server already knows the film's size and sends it with the playback's
  // answer, so the stage is the film's shape before the browser has read the video, where it was a
  // video's 300 × 150 and moved as the size arrived (the late-redraws audit's finding 2). A video
  // that knows its own shape (here its poster's, four times as tall as wide) keeps its own.
  it("draws the stage at the film's shape as the playback's answer says it, before the video knows its own", async () => {
    const mounted = await mount(
      <div style={{ width: "640px" }}>
        <FilmShapeContext value={{ width: 1440, height: 1080 }}>
          <FilmStage>
            <video className="film-player__video">
              <track kind="captions" />
            </video>
          </FilmStage>
          <FilmStage>
            <video className="film-player__video" poster={tallPoster}>
              <track kind="captions" />
            </video>
          </FilmStage>
        </FilmShapeContext>
        <FilmStage>
          <video className="film-player__video">
            <track kind="captions" />
          </video>
        </FilmStage>
      </div>,
    );
    try {
      const stages = (): DOMRect[] =>
        [...mounted.container.querySelectorAll<HTMLElement>(".film-player__stage")].map((stage) =>
          stage.getBoundingClientRect(),
        );
      // Once the video with a poster has read its shape from it, however long the poster takes, and
      // the stages stand still: not after a guess of 200 ms.
      await expect.poll(() => stages()[1]?.height ?? 0).toBeGreaterThan(480);
      await measuredAtRest(expect, () => stages().map(({ width, height }) => ({ width, height })));
      const [told, known, untold] = stages();
      expect(told?.width).toBe(640);
      expect(told?.height).toBe(480);
      expect(known?.height).toBeGreaterThan(480);
      expect(untold?.height).toBeLessThan(480);
    } finally {
      mounted.unmount();
    }
  });

  // The owner, 2026-12-28: the mouse pointer stood over a playing film after its controls hid.
  it("hides the mouse pointer over the film while its overlay is hidden, and shows it with the overlay", async () => {
    const mounted = await mount(
      <div className="film-player__stage">
        <video className="film-player__video">
          <track kind="captions" />
        </video>
        <div className="player-overlay" data-shown="hidden" />
      </div>,
    );
    try {
      const stage = mounted.container.querySelector<HTMLElement>(".film-player__stage");
      const overlay = mounted.container.querySelector<HTMLElement>(".player-overlay");
      if (stage === null || overlay === null) {
        throw new Error("no stage drawn");
      }
      expect(getComputedStyle(stage).cursor).toBe("none");
      for (const shown of ["full", "scrub", "convenience"]) {
        overlay.setAttribute("data-shown", shown);
        expect(getComputedStyle(stage).cursor).not.toBe("none");
      }
    } finally {
      mounted.unmount();
    }
  });
});
