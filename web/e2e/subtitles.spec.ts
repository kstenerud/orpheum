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

test("a chosen plain subtitle track is the browser's own captions, shown in and out of the video's own fullscreen (D611)", async ({
  page,
  browserName,
}) => {
  await signIn(page);
  await openFilm(page, timingFilm(browserName));
  await playFromTheStart(page).click();
  await expect.poll(() => isPlaying(page), { timeout: 30_000 }).toBe(true);
  // The subtitles' chooser, the overlay's Subtitles menu (D418 §1). The film's one track, after "Off".
  await (await subtitlesChoices(page)).getByRole("button", { name: longTrackName }).click();
  // Loaded, and showing: the track's styling does not matter, so no drawn layer is made and the
  // browser shows it on the page (D611), with no JASSUB canvas over the picture.
  await expect
    .poll(() => subtitleTracks(page), { timeout: 30_000 })
    .toEqual([{ mode: "showing", cues: 1 }]);
  await expect(page.locator(".JASSUB")).toHaveCount(0);
  // In the video's own fullscreen, and after it, the browser still shows them.
  await playerVideo(page).evaluate((video: HTMLVideoElement) => video.requestFullscreen());
  await expect.poll(() => subtitleTracks(page)).toEqual([{ mode: "showing", cues: 1 }]);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => subtitleTracks(page)).toEqual([{ mode: "showing", cues: 1 }]);
});
