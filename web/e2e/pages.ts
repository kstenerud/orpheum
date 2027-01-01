// SPDX-License-Identifier: MPL-2.0

/** What every browser test does to a page: reach the server, sign in, open a film, see it play. */

import { expect, type Locator, type Page, type Request } from "@playwright/test";

import { owner, serverAddressEnvVariable } from "./server.ts";

export function serverUrl(): string {
  const url = process.env[serverAddressEnvVariable];
  if (url === undefined) {
    throw new Error("the global setup did not start a server");
  }
  return url;
}

export async function signIn(page: Page): Promise<void> {
  await page.goto(serverUrl());
  await page.getByLabel("Username").fill(owner.name);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeHidden();
}

/**
 * The seed's libraries by the ids the server gives them, in the seed's order (server.ts): each is
 * a place of its own (D722), opened by its address.
 */
const libraryIds = { films: 1, series: 2 } as const;

/**
 * Opens a film's page from Films, waiting for the scan to have found it: its card in the grid,
 * not its row under Continue Watching, which a film played before also has and which plays it.
 */
export async function openFilm(page: Page, name: string): Promise<void> {
  await openFromItsList(page, "films", name);
}

/** Opens a series' page from Series, waiting for the scan to have found it, as openFilm a film's. */
export async function openSeries(page: Page, name: string): Promise<void> {
  await openFromItsList(page, "series", name);
}

/**
 * Opens the page of whichever film its library lists first, once the scan has found one: for what a
 * film's page offers whatever the film, as its start of a Watch Together session is (D722 §6).
 */
export async function openAnyFilm(page: Page): Promise<void> {
  const card = page.locator(".poster-grid a.poster-card__link").first();
  await expect(async () => {
    await page.goto(`${serverUrl()}/browse?library=${String(libraryIds.films)}`);
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  await card.click();
}

/** Opens the page of the title named name from its library, its card in the grid, once it is there. */
async function openFromItsList(page: Page, list: "films" | "series", name: string): Promise<void> {
  const card = page
    .locator(".poster-grid a.poster-card__link")
    .filter({ hasText: new RegExp(name) });
  await expect(async () => {
    await page.goto(`${serverUrl()}/browse?library=${String(libraryIds[list])}`);
    await expect(card).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  await card.click();
}

/**
 * Opens the films by the navigation. Its rail has the Films library as a place of its own where it
 * is a favorite, and otherwise Libraries, a link where the person reaches one library and a list of
 * them where more, each row a link (D722 §1, §5). A release before D722 has a banner with a Films link in it,
 * which cross-release.spec.ts presses through this. The rail is hidden until its libraries are read,
 * and Libraries before then leads elsewhere, so this waits for it.
 */
export async function openFilmsFromTheNavigation(page: Page): Promise<void> {
  const places = page.locator(".app-shell__watching, .navigation__area");
  await expect(places).toBeVisible({ timeout: 60_000 });
  const films = places.getByRole("link", { name: "Films", exact: true });
  if ((await films.count()) > 0) {
    await films.click();
    return;
  }
  // Libraries is the last of the places: after Home and the favorites in the rail.
  const way = places.locator('a[href^="/browse?library="], [role="button"]').last();
  await way.click();
  if ((await way.getAttribute("role")) === "button") {
    // The list's row names its library and then counts its titles (D722 §5).
    await page.getByRole("link", { name: /^Films(?: \d+)?$/u }).click();
  }
}

/**
 * The film page's link that plays the film from its start: Play, or From the start beside Resume where
 * the film was played before. The tests share one server and its films, so a film another test
 * played shows Resume and From the start in Play's place (check-pr, 2026-11-04). While a session or a
 * cast has it on Play says so in its own words (D755 §3; "Play on ‹screen›", R31), From the start
 * still after it: so the last of them in the page's main, never the bar's own Play.
 */
export function playFromTheStart(page: Page): Locator {
  return page
    .locator("main")
    .getByRole("link", {
      name: /^(Play|Play on .+|From the start|Resume from .+|Open remote|Open player)$/u,
    })
    .last();
}

/** A request for one of a film's chunks, which a film page makes only for a film on its ladder. */
const chunkRequest: RegExp = /\/bytes\/media\/chunks\/.+\.m4s/u;

/**
 * Opens a film's page once the film is on its ladder: its page then fills the player's first buffer
 * (D260 §3). A film whose timeline is not read yet plays as it is, which the server decides at
 * once after playLadderWaitMs, and under a loaded machine its read-through can take longer than
 * that; so the page is opened again until it preloads a chunk, as a person would come back to it.
 */
export async function openFilmOnItsLadder(page: Page, name: string): Promise<void> {
  // A listener heard by an assertion, which toPass retries: a waitForRequest that timed out failed
  // the test from inside it, 5.5 s into its 60 (check-pr, 2026-10-15, twice).
  let isPreloaded = false;
  const hear = (request: Request): void => {
    if (chunkRequest.test(request.url())) {
      isPreloaded = true;
    }
  };
  page.on("request", hear);
  try {
    await expect(async () => {
      isPreloaded = false;
      await openFilm(page, name);
      await expect.poll(() => isPreloaded, { timeout: 5000 }).toBe(true);
    }).toPass({ timeout: 60_000 });
  } finally {
    page.off("request", hear);
  }
}

/**
 * The video the page's player plays its film in, by the class the player gives it, its own or a
 * Watch Together session's kept one (film-player.tsx): never another video on the page, hidden or not.
 */
export function playerVideo(page: Page): Locator {
  return page.locator("video.film-player__video");
}

/** Whether the page's video has started: its picture has moved past the start and is not paused. */
export async function isPlaying(page: Page): Promise<boolean> {
  try {
    return await playerVideo(page).evaluate(
      (video: HTMLVideoElement) => video.currentTime > 0 && !video.paused,
      undefined,
      {
        timeout: 1000,
      },
    );
  } catch {
    return false; // no video on the page yet
  }
}

/**
 * A control of the player's overlay, over the film (D418 §1), by its name: the controls are hidden
 * while the film plays, so the pointer moves over the film first, as a person's would, which shows
 * them.
 */
export async function shownOverTheFilm(
  page: Page,
  name: string | RegExp,
): Promise<ReturnType<Page["locator"]>> {
  return await shownOver(page, "video", name); // the film's box, once the player has drawn it
}

/** The pill's name, its words after it: "On ‹screen› · Alone" or "· Together" (D766 §3). */
export const pillName: RegExp = /^Playing and watching: /u;

/**
 * The page's one pill (D766 §3), which opens the session sheet at its top: the bar's, or on a Play
 * page, which draws no bar in any form, the player's overlay's (D913 §2), found while the overlay is
 * hidden too, for what it says. Pressed there, it is shown first (shownOverTheFilm).
 */
export function thePill(page: Page): ReturnType<Page["locator"]> {
  return page
    .locator(".now-playing, .player-overlay")
    .getByRole("button", { name: pillName, includeHidden: true });
}

/** The session sheet the pill opens, Local devices above Watching with (D752 §4, D766 §3, D875). */
export function sessionSheet(page: Page): ReturnType<Page["getByRole"]> {
  return page.getByRole("dialog", { name: "Playing on and watching with" });
}

/**
 * The pill lit, within timeout: the film live beyond this screen, cast or watched together (D766
 * §3).
 */
export async function litPill(page: Page, timeout = 30_000): Promise<ReturnType<Page["locator"]>> {
  const pill = thePill(page);
  await expect(pill).toHaveClass(/session-chip--lit/u, { timeout });
  return pill;
}

/**
 * A control of the castee's page by its name. Held upright, the phone's panel under the key frame
 * (CasteePanel, .castee-play__page); off it, the player's own overlay over the key frame (CasteeWindow,
 * .castee-play__window; D787, P20), which a test's landscape window draws. Either hides with the
 * controls while the castee plays, so the pointer moves over the key frame first.
 */
export async function shownOverTheCastee(
  page: Page,
  name: string | RegExp,
): Promise<ReturnType<Page["locator"]>> {
  await shownOver(page, ".castee-play__stage", name);
  return page.locator(".castee-play__page, .castee-play__window").getByRole("button", { name });
}

/** The overlay's control by its name, the pointer moved over what (a selector) first, as a person's. */
async function shownOver(
  page: Page,
  what: string,
  name: string | RegExp,
): Promise<ReturnType<Page["locator"]>> {
  await page.locator(what).waitFor();
  const box = await page.locator(what).boundingBox();
  if (box !== null) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2 + 8);
  }
  return page.locator(".player-overlay").getByRole("button", { name });
}

/**
 * Opens the player's Audio & subtitles menu (💬, R61) and its list of subtitle tracks, a submenu
 * ("Subtitles: Off ›", D538), and returns the menu, its tracks' buttons in it. The menu's button is
 * the overlay's, shown by the pointer over the film, or on a phone's narrow window the pad's under
 * the picture (R42).
 */
export async function subtitlesChoices(page: Page): Promise<ReturnType<Page["getByRole"]>> {
  await shownOverTheFilm(page, "Audio & subtitles");
  await page
    .locator(".player-overlay, .page-controls")
    .getByRole("button", { name: "Audio & subtitles", exact: true })
    .click();
  const menu = page.getByRole("dialog", { name: "Audio & subtitles" });
  await menu.getByRole("button", { name: /^Subtitles: /u }).click();
  return menu;
}
