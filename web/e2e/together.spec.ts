// SPDX-License-Identifier: MPL-2.0

/**
 * Watch Together between two browsers, a host signed in and a guest by their link (M4's
 * acceptance, D252): the link works once, and only once joined; no credential is ever in an
 * address; a film the browser would play only muted offers its sound at a tap; the group plays on
 * from one episode into the next together; and voice between two fake microphones arrives within
 * D243 §9's bounds.
 */

import { readFileSync } from "node:fs";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { test } from "./browser-map.ts";
import { nightlyTag, oneBrowserTag, timingTag } from "./only-these-tests.ts";
import { thePill, isPlaying, openSeries, playerVideo, sessionSheet, signIn } from "./pages.ts";
import { series, warmUpFilm } from "./server.ts";
import {
  endSession,
  expectHeard,
  expectHearing,
  expectTalkRingMoves,
  expectVoiceWithinBounds,
  hostPlays,
  inStepWithinMs,
  join,
  offsetMs,
  pageWithMicrophone,
  seekOnlyInStepWithinMs,
  startSessionWithLink,
  talkAlone,
  talkBothWays,
  watchCorrections,
} from "./together-pages.ts";

/** How long two people talk before their voice is measured against D243 §9's bounds. */
const talkForMs = 15_000;

/** Every value a context holds that lets it act: its cookies and its stored tokens. */
async function credentialsOf(context: BrowserContext, page: Page): Promise<string[]> {
  const cookies = (await context.cookies()).map((cookie) => cookie.value);
  const stored = await page.evaluate(() => {
    const values: string[] = [];
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (let index = 0; index < storage.length; index++) {
        values.push(storage.getItem(storage.key(index) ?? "") ?? "");
      }
    }
    return values;
  });
  // A stored membership is JSON: its credential is the secret, not the object around it.
  const fromJson = stored.flatMap((value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null
        ? Object.values(parsed).filter((each): each is string => typeof each === "string")
        : [];
    } catch {
      return [value];
    }
  });
  return [...cookies, ...fromJson].filter((value) => value.length >= 16);
}

/** Every address a recorded context asked for, from its HAR. */
function addressesIn(harPath: string): string[] {
  const har: unknown = JSON.parse(readFileSync(harPath, "utf8"));
  const field = (value: unknown, name: string): unknown =>
    typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
  const entries = field(field(har, "log"), "entries");
  return (Array.isArray(entries) ? entries : []).map((entry: unknown) =>
    String(field(field(entry, "request"), "url")),
  );
}

test(
  "an invitation works until its session ends, another browser opening it is offered the place, and no credential is ever in an address",
  { tag: oneBrowserTag },
  async ({ browser }, testInfo) => {
    const hostHar = testInfo.outputPath("host.har");
    const guestHar = testInfo.outputPath("guest.har");
    const hostContext = await browser.newContext({ recordHar: { path: hostHar } });
    const guestContext = await browser.newContext({ recordHar: { path: guestHar } });
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await signIn(host);
    const link = await startSessionWithLink(host);
    const secret = link.slice(link.indexOf("#") + 1);

    // Opened and reloaded before joining, the link still works (D252 §5).
    await guest.goto(link);
    await expect(guest.getByRole("button", { name: "Join" })).toBeVisible();
    await guest.reload();
    await join(guest, link);
    await hostPlays(host, warmUpFilm);
    await expect.poll(() => isPlaying(guest), { timeout: 30_000 }).toBe(true);

    // A browser that would play the film only muted, as an iPhone does long after the Join tap, gets
    // the sound-on Pill over the picture, in this device's words, and its press turns the sound on.
    const video = playerVideo(guest);
    await video.evaluate((element: HTMLVideoElement) => {
      // eslint-disable-next-line no-param-reassign -- muting the guest's video is what is simulated
      element.muted = true;
      element.dispatchEvent(new Event("orpheumplayedmuted"));
    });
    const soundOn = guest.getByRole("button", { name: /^(?:Tap|Click) to turn the sound on$/u });
    const [picture, button] = await Promise.all([video.boundingBox(), soundOn.boundingBox()]);
    expect(
      picture !== null && button !== null && button.y + button.height <= picture.y + picture.height,
      "the sound-on Pill is over the picture",
    ).toBe(true);
    await soundOn.click();
    expect(await video.evaluate((element: HTMLVideoElement) => element.muted)).toBe(false);

    // Joined, it still works until the session ends, naming a place: another browser opening it is
    // asked whether to move the place there, with no name to give (D867 §4, §5, §13).
    const late = await browser.newContext();
    const latePage = await late.newPage();
    await latePage.goto(link);
    await expect(latePage.getByRole("button", { name: "Move here" })).toBeVisible();
    await expect(latePage.getByRole("button", { name: "Join" })).toHaveCount(0);

    const secrets = [
      secret,
      ...(await credentialsOf(hostContext, host)),
      ...(await credentialsOf(guestContext, guest)),
    ];
    await endSession(host);
    // Its session ended, it works no more: told as the page opens, not for something the person did,
    // a polite status, not an alert, in the one set of words for every link that does not work
    // (D778 §3). Opened in a new page: going to the address the page is already at moves within it,
    // and reads nothing again.
    const again = await late.newPage();
    await again.goto(link);
    await expect(again.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
    await expect(
      again.getByRole("status").filter({ hasText: "Ask whoever sent it for a new one" }),
    ).toBeVisible();
    await expect(again.getByRole("button", { name: "Move here" })).toHaveCount(0);
    await late.close();
    await hostContext.close();
    await guestContext.close();
    const addresses = [...addressesIn(hostHar), ...addressesIn(guestHar)];
    expect(addresses.length).toBeGreaterThan(10);
    for (const address of addresses) {
      for (const credential of secrets) {
        expect(address, "a credential in an address (D243 §3)").not.toContain(credential);
      }
    }
  },
);

/**
 * One person talks alone, the other never pressing Talk, and the other hears them (D281 §1). The
 * host's page loads again to play, so its voice device comes after the guest's: the guest offers
 * each call and the host's answers. An answerer's microphone must go out on the transceiver the
 * offer made, and an iPhone's went nowhere (the owner's test, 2026-10-11).
 */
for (const talker of ["the guest, offering", "the host, answering"] as const) {
  test(`${talker} the call, who alone talks, is heard by one who never pressed Talk (D281 §1)`, async ({
    browser,
  }) => {
    const hosting = await pageWithMicrophone(browser);
    const joining = await pageWithMicrophone(browser);
    const host = hosting.page;
    const guest = joining.page;
    await signIn(host);
    const link = await startSessionWithLink(host);
    await guest.goto(link);
    await join(guest, link);
    await hostPlays(host, warmUpFilm);
    await expectHearing(host, guest);
    const [speaker, listener] = talker === "the host, answering" ? [host, guest] : [guest, host];
    await talkAlone(speaker);
    await expectTalkRingMoves(speaker);
    await expectHeard([["the listener", listener]]);
    await endSession(host);
    await hosting.context.close();
    await joining.context.close();
  });
}

test(
  "voice between two fake microphones arrives one-way under 300 ms with under 2% concealed (D243 §9)",
  { tag: timingTag },
  async ({ browser }) => {
    const hosting = await pageWithMicrophone(browser);
    const joining = await pageWithMicrophone(browser);
    const host = hosting.page;
    const guest = joining.page;
    await signIn(host);
    const link = await startSessionWithLink(host);
    await guest.goto(link);
    await join(guest, link);
    await hostPlays(host, warmUpFilm);
    await talkBothWays(host, guest);
    await host.waitForTimeout(talkForMs);

    await expectVoiceWithinBounds([
      ["the host", host],
      ["the guest", guest],
    ]);
    await endSession(host);
    await hosting.context.close();
    await joining.context.close();
  },
);

/** Where the page's film stands, in seconds. */
async function playedTo(page: Page): Promise<number> {
  return await playerVideo(page).evaluate((video: HTMLVideoElement) => video.currentTime);
}

test(
  "the film plays on for the group as the host leaves it, and Watch Together's dialog stops it for everyone (D364 §15, D384 §2)",
  { tag: oneBrowserTag },
  async ({ browser }) => {
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    try {
      const host = await hostContext.newPage();
      const guest = await guestContext.newPage();
      await signIn(host);
      const link = await startSessionWithLink(host);
      await guest.goto(link);
      await join(guest, link);
      await hostPlays(host, warmUpFilm);
      await expect.poll(() => isPlaying(guest), { timeout: 30_000 }).toBe(true);
      // The host leaves the film for home; the bar's pill there opens the session sheet over
      // the page, not a page of its own (D384 §2, D722 §7, D752 §4).
      await host.goto(new URL("/", host.url()).href);
      await thePill(host).click();
      await expect(sessionSheet(host)).toBeVisible();
      await expect(host.locator("video")).toHaveCount(0);
      expect(new URL(host.url()).pathname).toBe("/");
      // The way back to the film is the bar's, under the sheet, which says who watches (R10, R20).
      await expect(host.getByRole("link", { name: "Back to the video" })).toHaveCount(1);
      await expect(sessionSheet(host).getByRole("link", { name: "Back to the film" })).toHaveCount(
        0,
      );
      // Leaving stops nothing: the guest's film goes on (D246 §5's stop on leaving withdrawn).
      const before = await playedTo(guest);
      await expect.poll(() => playedTo(guest), { timeout: 10_000 }).toBeGreaterThan(before + 1);
      expect(await isPlaying(guest)).toBe(true);
      await endSession(host);
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  },
);

/** How long the page's film is, in whole seconds: what tells the series' two episodes apart. */
async function lengthOf(page: Page): Promise<number> {
  try {
    return await playerVideo(page).evaluate(
      (video: HTMLVideoElement) => Math.round(video.duration),
      undefined,
      {
        timeout: 1000,
      },
    );
  } catch {
    return Number.NaN; // no video on the page, or two as one player hands over to the next
  }
}

/** What a guest never in step shows: the bound, every offset read and every correction sent (F4). */
function neverInStep(withinMs: number, offsets: number[], notes: readonly string[]): string {
  const sent = notes.length === 0 ? "none" : notes.join("; ");
  return `the guest never in step within ${String(withinMs)} ms; its offsets, ms: ${offsets.join(", ")}; its corrections: ${sent}`;
}

/**
 * Two members play the series' first episode to its end and on into the second together, the
 * host's Up next pressed or left for autoplay's countdown to run out.
 */
async function playsOnIntoTheNext(
  browser: Browser,
  how: "pressed" | "counted down",
): Promise<void> {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    const corrections = watchCorrections(guest);
    await signIn(host);
    const link = await startSessionWithLink(host);
    await guest.goto(link);
    await join(guest, link);
    // The series' page plays its next episode, the first (series.tsx's NextUpPlay).
    await openSeries(host, series);
    // Nothing of it watched, whatever the test before this one left on the worker's server: marked
    // watched and then unwatched, the whole series.
    await host.getByRole("button", { name: /^Mark all of .* as watched$/u }).click();
    await host.getByRole("button", { name: /^Mark all of .* as unwatched$/u }).click();
    await expect(host.getByRole("button", { name: /^Mark all of .* as watched$/u })).toBeVisible();
    await host.getByRole("link", { name: /^Play /u }).click();
    await expect.poll(() => isPlaying(guest), { timeout: 30_000 }).toBe(true);
    expect(await lengthOf(guest), "the guest plays the first episode").toBe(10);
    // The first ends, and the host's Up next puts the second on.
    await expect
      .poll(() => playerVideo(host).evaluate((video: HTMLVideoElement) => video.ended), {
        timeout: 30_000,
      })
      .toBe(true);
    // Pressed, or left alone until autoplay's countdown runs out (upNextCountdownMs, 10 s).
    if (how === "pressed") {
      await host.getByRole("button", { name: /Up next: /u }).click();
    }
    corrections.forget(); // the first episode's follower is gone
    await expect.poll(() => lengthOf(host), { timeout: 30_000 }).toBe(20);
    // The guest follows into it, sent no stop as the host's player moved on (D246 §5), and plays
    // it in step with the host.
    await expect
      .poll(() => lengthOf(guest), { timeout: 30_000, message: "the guest plays the second" })
      .toBe(20);
    await expect.poll(() => isPlaying(guest), { timeout: 30_000 }).toBe(true);
    // Every reading is kept, so a failure shows whether the offset was closing or held (F4). A
    // guest gone seek-only is in step within the drift it leaves alone (the owner, 2026-12-26).
    const offsets: number[] = [];
    const withinMs = (): number =>
      corrections.wentSeekOnly() ? seekOnlyInStepWithinMs : inStepWithinMs;
    try {
      await expect
        .poll(
          async () => {
            // Signed, the host's position less the guest's: below 0, the guest is ahead (F4).
            const offset = (await offsetMs(host, guest)) ?? Number.POSITIVE_INFINITY;
            offsets.push(Math.round(offset));
            return Math.abs(offset) <= withinMs();
          },
          { timeout: 30_000 },
        )
        .toBe(true);
    } catch (cause) {
      throw new Error(neverInStep(withinMs(), offsets, corrections.notes()), { cause });
    }
    await endSession(host);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
}

test(
  "the group plays on from one episode into the next together, the host's Up next putting it on for everyone (D339)",
  // Timed: the guest plays the second within inStepWithinMs of the host. Its catch-up ends up to the
  // drift left alone behind where it takes the group to be, and beside the first pass's other workers
  // the pages' views of the group differ by tens of ms to 240 under load: CI's 2-vCPU run, 238 ms
  // apart (2026-11-29).
  { tag: [oneBrowserTag, timingTag] },
  async ({ browser }) => {
    await playsOnIntoTheNext(browser, "pressed");
  },
);

test(
  "the group plays on into the next episode together with no press, autoplay's countdown putting it on for everyone (D339)",
  // Nightly: the countdown is the product's ten seconds, which no test can shorten.
  { tag: [oneBrowserTag, timingTag, nightlyTag] },
  async ({ browser }) => {
    await playsOnIntoTheNext(browser, "counted down");
  },
);

/** A key no Watch Together message has, which the host's page adds to its first Watch Together ping. */
const keyTheCoreDoesNotKnow = "e2eKeyNoMessageHas";

/**
 * Makes the page's first Watch Together ping carry key, one the core does not know, as a client with
 * a bug would send it; every other message goes to the core as the page sent it.
 */
async function addAKeyToTheFirstPing(page: Page, key: string): Promise<void> {
  let isAdded = false;
  await page.routeWebSocket(/\/api\/v1\/socket$/u, (socket) => {
    const core = socket.connectToServer();
    // A Watch Together socket's hello names its channel (D675 §5); the live channel's pings are let be.
    let isTogether = false;
    socket.onMessage((sent) => {
      if (typeof sent === "string" && sent.includes('"type":"hello"')) {
        isTogether = sent.includes('"channel":"together"');
      }
      if (!isAdded && isTogether && typeof sent === "string" && sent.includes('"type":"ping"')) {
        const message: unknown = JSON.parse(sent);
        if (typeof message === "object" && message !== null) {
          isAdded = true;
          core.send(JSON.stringify({ ...message, [key]: 1 }));
          return;
        }
      }
      core.send(sent);
    });
  });
}

test(
  "a key the core refused in a current page's Watch Together message is reported as this client's bug (D670)",
  { tag: oneBrowserTag },
  async ({ browser }) => {
    const context = await browser.newContext();
    const host = await context.newPage();
    await addAKeyToTheFirstPing(host, keyTheCoreDoesNotKnow);
    const reported: string[] = [];
    host.on("console", (message) => {
      if (message.text().includes(keyTheCoreDoesNotKnow)) {
        reported.push(message.text());
      }
    });
    try {
      await signIn(host);
      await startSessionWithLink(host);
      // Answered by the page (D670): the core speaks its protocol version, so the key is its bug,
      // asking the server nothing (D675 §12), and it says which build it runs; the SDK's own answer
      // could say only that nothing says the page is older.
      await expect
        .poll(() => reported.join("\n"), { timeout: 30_000 })
        .toMatch(
          /the core speaks this page's protocol version, and this page (?:runs index-[\w-]+\.js|has no build of the core's own), so the key is a bug in this client/u,
        );
      expect(reported.join("\n")).not.toContain("nothing says this page is older");
      await endSession(host);
    } finally {
      await context.close();
    }
  },
);
