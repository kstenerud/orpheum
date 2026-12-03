// SPDX-License-Identifier: MPL-2.0

import { expect, type Page } from "@playwright/test";

import { test } from "./browser-map.ts";
import {
  isPlaying,
  openFilm,
  playerVideo,
  playFromTheStart,
  signIn,
  subtitlesChoices,
} from "./pages.ts";
import { longTrackName, timingFilm } from "./server.ts";

/** The video's subtitle text tracks: how each is shown, and how many captions it has loaded. */
async function subtitleTracks(page: Page): Promise<{ mode: string; cues: number }[]> {
  return await playerVideo(page).evaluate((video: HTMLVideoElement) =>
    [...video.textTracks]
      .filter((track) => track.kind === "subtitles")
      .map((track) => ({ mode: track.mode, cues: track.cues?.length ?? 0 })),
  );
}

test("a chosen plain subtitle track is the page's own caption, and the browser's own captions in the video's own fullscreen (D611, D612)", async ({
  page,
  browserName,
}) => {
  await signIn(page);
  await openFilm(page, timingFilm(browserName));
  await playFromTheStart(page).click();
  await expect.poll(() => isPlaying(page), { timeout: 30_000 }).toBe(true);
  // The subtitles' chooser, the overlay's Subtitles menu (D418 §1). The film's one track, after "Off".
  await (await subtitlesChoices(page)).getByRole("button", { name: longTrackName }).click();
  // Loaded and hidden: the track's styling does not matter, so the page draws its active cues as
  // its own caption (D612), the browser draws none, and no JASSUB canvas is over the picture.
  await expect
    .poll(() => subtitleTracks(page), { timeout: 30_000 })
    .toEqual([{ mode: "hidden", cues: 1 }]);
  await expect(page.locator(".film-player__caption")).toHaveCount(1);
  await expect(page.locator(".JASSUB")).toHaveCount(0);
  // In the video's own fullscreen, where nothing the page draws is seen, the browser shows them;
  // after it, the page's caption again.
  await playerVideo(page).evaluate((video: HTMLVideoElement) => video.requestFullscreen());
  await expect.poll(() => subtitleTracks(page)).toEqual([{ mode: "showing", cues: 1 }]);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => subtitleTracks(page)).toEqual([{ mode: "hidden", cues: 1 }]);
});
