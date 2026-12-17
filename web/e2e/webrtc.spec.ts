// SPDX-License-Identifier: MPL-2.0

import { expect } from "@playwright/test";

import { test } from "./browser-map.ts";
import { oneBrowserTag } from "./only-these-tests.ts";
import {
  isPlaying,
  openFilmsFromTheNavigation,
  playerVideo,
  playFromTheStart,
  serverUrl,
  signOverTheFilm,
  signIn,
} from "./pages.ts";
import { warmUpFilm } from "./server.ts";
import { endSession, inviteDialog, join, makeAnnasLink } from "./together-pages.ts";

/**
 * A tab on the WebRTC path sends nothing of the API over HTTP, its own requests or the loads the
 * browser makes by itself, which the service worker hands to the page's transport (D273 §8).
 */
test("once on the WebRTC path, a tab finds and plays a film with nothing of the API over HTTP (D273 §8)", async ({
  page,
  context,
}) => {
  await signIn(page);
  // The app says in the console when its requests move, and when its media does.
  const moved = (what: string): Promise<unknown> =>
    page.waitForEvent("console", (message) =>
      message.text().includes(`${what} now go over WebRTC`),
    );
  const requestsMoved = moved("requests");
  const mediaMoved = page.waitForEvent("console", (message) =>
    message.text().includes("media now goes over WebRTC"),
  );
  await page.goto(`${serverUrl()}/?transport=webrtc`);
  await Promise.all([requestsMoved, mediaMoved]);

  // What reaches the network: a load the service worker answers through the page never does.
  const overHttp: string[] = [];
  await context.route("**/api/v1/**", async (route) => {
    overHttp.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    await route.continue();
  });
  // Within the app, as a person moves about: a reload would start the app again, on HTTP until it
  // connects anew.
  await openFilmsFromTheNavigation(page);
  const card = page
    .locator(".poster-grid a.poster-card__link")
    .filter({ hasText: new RegExp(warmUpFilm, "u") });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await card.click();
  await expect(page.getByRole("heading", { name: warmUpFilm })).toBeVisible();
  await playFromTheStart(page).click();
  await expect.poll(() => isPlaying(page), { timeout: 30_000 }).toBe(true);
  expect(overHttp).toEqual([]);
});

/**
 * A host on the WebRTC path runs a Watch Together session over a data channel, never a WebSocket,
 * and a guest on HTTP joins it and follows the host's film (D273 §8, W3).
 */
test(
  "a host on the WebRTC path runs a Watch Together session with no WebSocket, and a guest follows it",
  { tag: oneBrowserTag },
  async ({ browser }) => {
    const host = await (await browser.newContext()).newPage();
    await signIn(host);
    const moved = host.waitForEvent("console", (message) =>
      message.text().includes("media now goes over WebRTC"),
    );
    await host.goto(`${serverUrl()}/?transport=webrtc`);
    await moved;
    const sockets: string[] = [];
    host.on("websocket", (socket) => sockets.push(socket.url()));

    // A film's page starts a session, its Play button's picker's Watch together opening the dialog
    // over it (D740 §1), reached with no load of a page, which would leave the WebRTC path.
    await openFilmsFromTheNavigation(host);
    const card = host
      .locator(".poster-grid a.poster-card__link")
      .filter({ hasText: new RegExp(warmUpFilm, "u") });
    await expect(card).toBeVisible({ timeout: 60_000 });
    await card.click();
    const watchTogether = async (): Promise<void> => {
      await host.locator(".play-button__where").click();
      await host
        .getByRole("dialog", { name: "Play on" })
        .getByRole("button", { name: /^Watch together/u })
        .click();
    };
    await watchTogether();
    // With no session on it opens on the invite, whose Make link starts one (D740's slice 5).
    const end = host.getByRole("button", { name: "End session for everyone" });
    await expect(inviteDialog(host).or(end)).toBeVisible();
    if (await end.isVisible()) {
      await end.click();
      await host.getByRole("button", { name: "End it" }).click();
      // Ending it closes the dialog (D385's Also): the page's start opens it again to start one.
      await watchTogether();
    }
    const link = await makeAnnasLink(host);
    // Escape closes the link's dialog and Watch Together with it (D538 §2; the owner, 2026-12-17),
    // the session left on, before the page is used again.
    await host.keyboard.press("Escape");
    await expect(host.getByRole("dialog")).toHaveCount(0);

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(link);
    await join(guest, link);

    await playFromTheStart(host).click();
    await expect(playerVideo(host)).toHaveCount(1, { timeout: 30_000 });
    await signOverTheFilm(host, "Watch Together is on: its controls");
    await expect.poll(() => isPlaying(guest), { timeout: 30_000 }).toBe(true);
    expect(sockets).toEqual([]);
    await endSession(host);
  },
);
