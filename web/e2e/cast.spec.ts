// SPDX-License-Identifier: MPL-2.0

/**
 * Casting between two of a person's own devices, a session with a device (D364; D337, D338): two
 * browsers signed in as the owner are two devices; one plays a film and casts to the other from the
 * Cast sign over its film, which asks nothing there (D468) and plays it with a television's controls
 * while the first is its remote, the page it cast from staying where it is (D384 §2); every film the
 * first then plays goes to the second, which waits full screen and ready between them; the receiver
 * goes home as the cast ends by the remote's Stop casting or the receiver's own Stop casting here,
 * the first then playing the film itself (D446): at once after its own Stop, after the receiver's
 * on its Play here, its remote saying the receiver took control (D552 §4, D553 §2). While it
 * receives, a third device's Cast dialog shows it unavailable, no device taking it over (D386 §1).
 */

import { expect, type Browser, type Page } from "@playwright/test";

import { test } from "./browser-map.ts";
import { oneBrowserTag, timingTag } from "./only-these-tests.ts";
import {
  isPlaying,
  playerVideo,
  openFilm,
  playFromTheStart,
  shownOverTheFilm,
  pillName,
  thePill,
  sessionSheet,
  signIn,
  shownOverTheCastee,
} from "./pages.ts";
import { minuteFilm, secondFilm, warmUpFilm } from "./server.ts";

/** Where the page's video is in its film, in seconds. */
async function secondsIntoTheFilm(page: Page): Promise<number> {
  return await playerVideo(page).evaluate((video: HTMLVideoElement) => video.currentTime);
}

/** Whether the page's video is paused. */
async function isPaused(page: Page): Promise<boolean> {
  return await playerVideo(page).evaluate((video: HTMLVideoElement) => video.paused);
}

/**
 * Whether the page's video is held paused with film left to play: a film that played to its end
 * reads as paused too, so a short film would pass a paused claim by ending.
 */
async function isPausedBeforeItsEnd(page: Page): Promise<boolean> {
  return await playerVideo(page).evaluate(
    (video: HTMLVideoElement) => video.paused && !video.ended,
  );
}

/**
 * How soon a receiver pauses after its remote's Pause, at most, in ms: a LAN's push takes tens of
 * milliseconds, and a receiver behind its remote's window took seven seconds (the owner, 2026-10-28).
 */
const pausedWithinMs = 1000;

/**
 * Shows the page as hidden, or shown again, as a browser does a window behind another: the receiver
 * and its remote side by side on one computer, the remote's window over the receiver's. A headless
 * browser's page is never hidden of itself.
 */
async function setHidden(page: Page, isHidden: boolean): Promise<void> {
  await page.evaluate((isNowHidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (isNowHidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, isHidden);
}

/** The remote of a cast, by its heading, the receiver it plays on: "On: Chrome on Windows". */
function castRemote(sender: Page): ReturnType<Page["getByRole"]> {
  return sender.getByRole("heading", { name: /^On: /u });
}

/**
 * The film the remote's cast plays, named by the remote's h1 over its "On:" heading: the way back is
 * the bar's off a television, no longer a ← over the remote naming the film (D787 §4).
 */
function castRemoteFilm(sender: Page, film: string): ReturnType<Page["getByRole"]> {
  return sender
    .getByRole("region", { name: /^On: /u })
    .getByRole("heading", { level: 1, name: film, exact: true });
}

/**
 * Another device's row in page's Local devices, past this device's, which is first (D875 §1): the
 * first of them, or where isBusy the one not Idle, the receiver among idle others.
 */
function otherDeviceRow(page: Page): ReturnType<Page["locator"]> {
  return sessionSheet(page)
    .locator(".local-devices li:not(:first-child)")
    .first()
    .getByRole("button");
}

/**
 * This device's row in page's Local devices, the first (D875 §1): while it casts, the device it casts
 * to has no row, and this one's details hold Stop casting (D875 §1, §3).
 */
function thisDeviceRow(page: Page): ReturnType<Page["locator"]> {
  return sessionSheet(page).locator(".local-devices li:first-child").getByRole("button");
}

/** A button of the details a Local devices row opens, by its label (D875 §3). */
function detailsButton(page: Page, label: RegExp): ReturnType<Page["getByRole"]> {
  return page.getByRole("dialog").getByRole("button", { name: label });
}

/**
 * Signs two devices in, plays the film (the warm-up's unless named) on the first and casts to the
 * second from the Cast sign over it,
 * the film moving with it: the second takes it as it is handed and plays it; then runs what
 * the test does with them, and closes both, so a device of one test is never another's to cast to.
 */
async function castBetweenTwo(
  browser: Browser,
  then: (devices: { sender: Page; receiver: Page }) => Promise<void>,
  film: string = warmUpFilm,
): Promise<void> {
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  try {
    await then(
      await castFromOneToTheOther(
        await senderContext.newPage(),
        await receiverContext.newPage(),
        film,
      ),
    );
  } finally {
    await senderContext.close();
    await receiverContext.close();
  }
}

/** castBetweenTwo's cast, from sender to receiver. */
async function castFromOneToTheOther(
  sender: Page,
  receiver: Page,
  film: string,
): Promise<{ sender: Page; receiver: Page }> {
  await signIn(sender);
  await signIn(receiver); // open on its home page, as a TV left on would be
  await openFilm(sender, film);
  await playFromTheStart(sender).click();
  await expect.poll(async () => await isPlaying(sender), { timeout: 30_000 }).toBe(true);
  // Cast's sign is the pill, the overlay's on the Play page (D766 §3, D913 §2), which opens the
  // session sheet at Local devices over the Play page, which stays where it is (D752 §4, D875; the
  // owner, 2026-11-04): the receiver's row opens its details, whose Cast to casts (D875 §3).
  const playAddress = sender.url();
  await expect(thePill(sender)).not.toHaveClass(/session-chip--lit/u, { timeout: 30_000 });
  await (await shownOverTheFilm(sender, pillName)).click();
  await otherDeviceRow(sender).click();
  await detailsButton(sender, /^Cast to /u).click();
  // The receiver asks nothing (D468): it takes the cast as it is handed, so the sender hands off at
  // once, and it plays, its page pressed at sign-in.
  await expect(castRemote(sender)).toBeVisible({ timeout: 10_000 });
  // The receiver, signed in fresh, keeps the name its browser gave itself: nothing asks for a better
  // one as a cast starts, the screen being renamed from its cast's ⚙ instead (D817 §2).
  await expect(sender.getByRole("dialog", { name: "Name this screen" })).toHaveCount(0);
  // The sheet stays open, back at its list (D752 §4), the receiver's row gone and This device's
  // details now holding Stop casting (D875 §1, §3); Back returns to the list, and Done closes it.
  await expect(sessionSheet(sender).locator(".local-devices li")).toHaveCount(1);
  await thisDeviceRow(sender).click();
  await expect(detailsButton(sender, /^Stop casting/u)).toBeVisible({ timeout: 10_000 });
  await sender.getByRole("dialog").getByRole("button", { name: "Back", exact: true }).click();
  await sessionSheet(sender).getByRole("button", { name: "Done", exact: true }).click();
  await expect(sessionSheet(sender)).toHaveCount(0);
  await expect(receiver.getByRole("dialog", { name: /wants to use this device/u })).toHaveCount(0);
  await expect(receiver.getByRole("button", { name: "Press OK to start" })).toHaveCount(0);
  expect(sender.url()).toBe(playAddress);
  await expect(sender.locator("video")).toHaveCount(0);
  await expect(thePill(sender)).toHaveClass(/session-chip--lit/u);
  // The device that cast, named beside Stop casting here in the overlay, shown or not (D740's board 45).
  await expect(receiver.locator(".stop-casting-here__from")).toHaveText(/^From \S/u, {
    timeout: 10_000,
  });
  await expect.poll(async () => await isPlaying(receiver), { timeout: 30_000 }).toBe(true);
  return { sender, receiver };
}

test(
  "a person casts to another of their devices, controls it, plays a second film there with no question, and the receiver's Escape ends nothing",
  // Timed: the receiver pauses within pausedWithinMs of its remote's Pause.
  { tag: [oneBrowserTag, timingTag] },
  async ({ browser }) => {
    await castBetweenTwo(browser, async ({ sender, receiver }) => {
      await expect(receiver.locator(".player-overlay")).toHaveCount(1);

      // A computer's hidden page plays on, so its receiver follows its remote hidden or not.
      await setHidden(receiver, true);
      await (await shownOverTheCastee(sender, "Pause")).click();
      await expect
        .poll(async () => await isPaused(receiver), { timeout: pausedWithinMs, intervals: [50] })
        .toBe(true);
      await setHidden(receiver, false);
      await (await shownOverTheCastee(sender, /^Play$/u)).click();
      await expect.poll(async () => await isPaused(receiver), { timeout: 10_000 }).toBe(false);

      // The session goes on: the next film the sender plays plays on the receiver (D364 §3).
      const firstAddress = receiver.url();
      await openFilm(sender, secondFilm);
      await playFromTheStart(sender).click();
      await expect(castRemoteFilm(sender, secondFilm)).toBeVisible({
        timeout: 10_000,
      });
      await expect(sender.locator("video")).toHaveCount(0);
      await expect.poll(() => receiver.url(), { timeout: 10_000 }).not.toBe(firstAddress);
      await expect(receiver.getByRole("dialog", { name: /wants to use this device/u })).toHaveCount(
        0,
      );
      await expect.poll(async () => await isPlaying(receiver), { timeout: 30_000 }).toBe(true);

      // The remote is found again from any page by the bar of what plays elsewhere, whose film
      // goes to it, on the film's Play page (D364 §8, D722 §6).
      await sender.goto(new URL("/browse?library=1", sender.url()).href);
      await sender.locator("a.now-playing__open").click();
      await expect(castRemote(sender)).toBeVisible({ timeout: 10_000 });
      // The remote has joined its session again, which says how the receiver plays: "On: ‹device›"
      // comes first, from the live connection, and a cast ended as the remote said hello was
      // only "over" to it, the server knowing the session no more (check-pr, 2026-10-29).
      // The remote's ⚙ is drawn once the receiver has said how it plays, its Report a problem
      // taking that playback (D524 §2); How it plays itself is no longer shown there (R44).
      await (await shownOverTheCastee(sender, "Settings")).click();
      await expect(sender.getByRole("button", { name: "Report a problem" })).toBeVisible({
        timeout: 10_000,
      });
      await expect(sender.getByText(/^Playing: /u)).toHaveCount(0);
      await sender.keyboard.press("Escape");

      // Escape on the receiver ends nothing: the film plays on there, the cast still the sender's to
      // end (the owner, 2026-11-07, the 11-20 batch's answer 4).
      const receiverAddress = receiver.url();
      await receiver.keyboard.press("Escape");
      await receiver.waitForTimeout(1_000); // the end it once caused came within this
      expect(receiver.url()).toBe(receiverAddress);
      await expect.poll(async () => await isPlaying(receiver), { timeout: 10_000 }).toBe(true);
      await expect(thePill(sender)).toHaveClass(/session-chip--lit/u);
      await expect(castRemote(sender)).toBeVisible();
    });
  },
);

test(
  "a receiver showing a cast stays another device's target, and goes home when the remote stops casting, its one way to bring the film back, the remote's page staying where it is",
  { tag: oneBrowserTag },
  async ({ browser }) => {
    const thirdContext = await browser.newContext();
    try {
      await castBetweenTwo(
        browser,
        async ({ sender, receiver }) => {
          // A third device's Cast dialog lists what is reachable: the sender, its tab in front, and the
          // receiver while it receives, which a cast from here would take over, the last cast winning
          // (D867 §8, reversing D386 §1; the owner, 2026-11-23: "Just show the name and type of
          // anything currently reachable").
          const third = await thirdContext.newPage();
          await signIn(third);
          await openFilm(third, minuteFilm);
          await thePill(third).click();
          // Local devices lists itself first, then the two (D875 §1).
          const listed = sessionSheet(third).locator(".local-devices li");
          await expect(listed).toHaveCount(3, { timeout: 10_000 });
          for (const each of await listed.getByRole("button").all()) {
            await expect(each).toBeEnabled();
          }

          // The remote brings the film back by Stop casting alone (D388), in the receiver's details
          // in This device's details in the session sheet its Cast sign opens (D444, D752 §4, D875 §3).
          await expect(
            sender.getByRole("button", { name: "Play on this device instead" }),
          ).toHaveCount(0);
          const playAddress = sender.url();
          await (await shownOverTheCastee(sender, pillName)).click();
          await thisDeviceRow(sender).click();
          const stop = detailsButton(sender, /^Stop casting/u);
          await expect(stop).toBeVisible();
          // Far enough in that a film back at its start would show.
          await expect
            .poll(async () => await secondsIntoTheFilm(receiver), { timeout: 30_000 })
            .toBeGreaterThan(4);
          const receiverWasAt = await secondsIntoTheFilm(receiver);
          await stop.click();
          // Asked first (D822): its confirm's Stop casting ends the cast.
          await sender
            .getByRole("alertdialog")
            .getByRole("button", { name: "Stop casting" })
            .click();
          await expect(thePill(sender)).not.toHaveClass(/session-chip--lit/u, {
            timeout: 10_000,
          });
          await expect.poll(() => new URL(receiver.url()).pathname, { timeout: 10_000 }).toBe("/");
          // The film swaps back to the video here as the receiver had it, playing: this tab's own Stop
          // (D564 §1, amending D555 §5). A minute long, it cannot reach its end inside the wait.
          await expect(playerVideo(sender)).toHaveCount(1, { timeout: 30_000 });
          await expect.poll(async () => await isPlaying(sender), { timeout: 10_000 }).toBe(true);
          // From where the receiver had it, not the film's start: two seconds allow for its last report.
          expect(await secondsIntoTheFilm(sender)).toBeGreaterThan(receiverWasAt - 2);
          expect(sender.url()).toBe(playAddress);
          // Its cast over, the receiver is a target again (D386 §1), listed beside the sender.
          await expect(listed).toHaveCount(3, { timeout: 10_000 });
        },
        minuteFilm,
      );
    } finally {
      await thirdContext.close();
    }
  },
);

test(
  "a receiver ends the cast by its own Stop casting here, over its film, going home as the sender swaps the film back to the video here, paused, saying nothing of the end",
  { tag: oneBrowserTag },
  async ({ browser }) => {
    await castBetweenTwo(
      browser,
      async ({ sender, receiver }) => {
        await expect.poll(async () => await isPlaying(receiver), { timeout: 30_000 }).toBe(true);
        const playAddress = sender.url();
        // The overlay's first row, reached by Up, heads with it (D446 §3).
        const stopHere = await shownOverTheFilm(receiver, "Stop casting here");
        await stopHere.click();
        // Asked first (D822): its confirm's Stop casting here ends the cast.
        await receiver
          .getByRole("alertdialog")
          .getByRole("button", { name: "Stop casting here" })
          .click();
        await expect.poll(() => new URL(receiver.url()).pathname, { timeout: 10_000 }).toBe("/");
        await expect(thePill(sender)).not.toHaveClass(/session-chip--lit/u, {
          timeout: 10_000,
        });
        // The sender's page swaps the film back to the video here, paused, the person alone, with no
        // note of the end and nothing to press (D555 §5, amending D552 §4).
        await expect(playerVideo(sender)).toHaveCount(1, { timeout: 30_000 });
        await expect
          .poll(async () => await isPausedBeforeItsEnd(sender), { timeout: 10_000 })
          .toBe(true);
        await expect(sender.getByText(/took control/u)).toHaveCount(0);
        await expect(sender.getByRole("button", { name: "Play here", exact: true })).toHaveCount(0);
        expect(sender.url()).toBe(playAddress);
        // A minute long: the warm-up's ten seconds could reach their end before the swap back ended
        // under load, and a film at its end is not paused before it (F23).
      },
      minuteFilm,
    );
  },
);
