// SPDX-License-Identifier: MPL-2.0

/**
 * M4's acceptance (cut-a's M4 row; D243 §9; D252): under each network profile, shaped by the
 * kernel's netem on the loopback every packet between the browsers and the server crosses, a host
 * in Chrome and a guest in Firefox stay within 200 ms of each other 95% of the time for the run,
 * and their voice arrives within its bounds at the end.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, get as httpGet } from "node:http";
import { expect, firefox, test, type Browser, type Page } from "@playwright/test";

import {
  acceptanceFilm,
  acceptanceMinutes,
  chosenProfiles,
  type NetworkProfile,
} from "./acceptance-server.ts";
import { firefoxUserPrefs } from "./browsers.ts";
import { loadSince, markLoad } from "./machine-load.ts";
import { playerVideo, signIn } from "./pages.ts";
import {
  endSession,
  expectVoiceMeasureWithinBounds,
  expectVoiceWithinBounds,
  hostPlays,
  inStepWithinMs,
  isTimingMiss,
  join,
  offsetMs,
  pageWithMicrophone,
  startSessionWithLink,
  talkBothWays,
  timingBound,
  timingBoundWaited,
  voiceMeasureBetween,
  voiceReports,
} from "./together-pages.ts";

/** D243 §9: two clients within inStepWithinMs of each other 95% of the time. */
const inStepAtLeastShare = 0.95;
/** How long a voice call may take to connect under a profile's loss and delay. */
const voiceConnectsWithinMs = 120_000;
/** How often the two players' positions are compared. */
const sampleEveryMs = 1000;

/** The loopback's packet size a real link has, which ./dev sets as it starts the container (D262 §1). */
const realLinkMtu = 1500;

/**
 * Fails unless the loopback carries a real link's packets: at its own 64 KB, one TCP packet of the
 * film held a voice packet behind it for a tenth of a second under the congested profile.
 */
function expectRealLinkPackets(): void {
  const mtu = Number(readFileSync("/sys/class/net/lo/mtu", "utf8").trim());
  if (mtu !== realLinkMtu) {
    throw new Error(
      `the loopback's MTU is ${String(mtu)}, not ${String(realLinkMtu)}: run the acceptance through ./dev`,
    );
  }
}

/** How long each profile's voice-only run talks: a few minutes say what the call carries. */
const voiceAloneMinutes = Math.min(3, acceptanceMinutes());
/** How long a paused film's players are let fill their buffers before voice is measured alone. */
const downloadsSettleMs = 60_000;

/** iproute2's tc, which the development image lets the developer run on the loopback (D252 §1). */
function tc(...tcArguments: readonly string[]): void {
  const binary = ["/usr/sbin/tc", "/sbin/tc"].find((path) => existsSync(path));
  if (binary === undefined) {
    throw new Error("tc is not installed: run the acceptance in the development image (./dev)");
  }
  execFileSync(binary, tcArguments, { stdio: "pipe" });
}

/** The value at the share of the sorted values, e.g. 0.95 for the 95th percentile. */
function percentile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? Number.NaN;
}

/**
 * Both pages as they were, kept in the failed run's results folder: what each person saw says
 * why.
 */
async function keepPages(pages: readonly (readonly [string, Page])[]): Promise<void> {
  for (const [who, page] of pages) {
    const name = who.replaceAll(" ", "-");
    await page.screenshot({ fullPage: true, path: test.info().outputPath(`${name}.png`) });
    writeFileSync(test.info().outputPath(`${name}.txt`), await page.locator("body").innerText());
  }
}

/**
 * A long-lived bulk download through the loopback for as long as it runs, the household's other
 * traffic under the congested profile (D263 §1, RFC 8867 §5.6): a server sending without end and a
 * client reading and dropping it, both with the kernel's own congestion control. Returns the stop.
 */
async function competingDownload(): Promise<() => Promise<void>> {
  const chunk = Buffer.alloc(64 * 1024);
  const server = createServer((_request, response) => {
    const send = (): void => {
      while (response.write(chunk)) {
        // until the socket's buffer is full; drain sends on
      }
    };
    response.on("drain", send);
    send();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  const request = httpGet({ host: "127.0.0.1", port, path: "/" }, (response) => {
    response.resume();
  });
  request.on("error", () => undefined); // ended by the stop
  return async () => {
    request.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  };
}

/**
 * Shapes the loopback as profile says, a netem stage and its tbf bottleneck, with its competing
 * download where it has one; returns the unshaping.
 */
async function shape(profile: NetworkProfile): Promise<() => Promise<void>> {
  expectRealLinkPackets();
  tc("qdisc", "replace", "dev", "lo", "root", "handle", "1:", "netem", ...profile.netem);
  tc("qdisc", "add", "dev", "lo", "parent", "1:1", "handle", "2:", "tbf", ...profile.bottleneck);
  const stopCompeting = profile.hasCompetingDownload ? await competingDownload() : undefined;
  return async () => {
    await stopCompeting?.();
    tc("qdisc", "del", "dev", "lo", "root");
  };
}

/**
 * Voice with no film beside it, the fair comparison with another app's call (D262 §1), between a
 * host in Chrome and a guest in guestBrowser, held to its bounds unless best effort. Voice is on
 * the player's page, so the host plays and pauses, the downloads are let settle, and the call is
 * measured over a window of its own.
 */
async function talkAlone(
  profile: NetworkProfile,
  browsers: { readonly host: Browser; readonly guest: Browser },
  isBestEffort: boolean,
): Promise<void> {
  const { host: hostBrowser, guest: guestBrowser } = browsers;
  const hosting = await pageWithMicrophone(hostBrowser);
  const joining = await pageWithMicrophone(guestBrowser);
  const host = hosting.page;
  const guest = joining.page;
  await signIn(host);
  const link = await startSessionWithLink(host);
  await guest.goto(link);
  await join(guest, link);
  await hostPlays(host, acceptanceFilm(profile.name));
  await talkBothWays(host, guest, { connectsWithinMs: voiceConnectsWithinMs });
  await playerVideo(host).evaluate((video: HTMLVideoElement) => {
    video.pause();
  });
  await host.waitForTimeout(downloadsSettleMs);
  const before = await Promise.all([voiceReports(host), voiceReports(guest)]);
  await host.waitForTimeout(voiceAloneMinutes * 60_000);
  const after = await Promise.all([voiceReports(host), voiceReports(guest)]);
  const pair = `${profile.name}, voice alone, guest in ${guestBrowser.browserType().name()}`;
  expectVoiceMeasureWithinBounds(
    `${pair}: the host`,
    voiceMeasureBetween(before[0], after[0]),
    isBestEffort,
  );
  expectVoiceMeasureWithinBounds(
    `${pair}: the guest`,
    voiceMeasureBetween(before[1], after[1]),
    isBestEffort,
  );
  await endSession(host);
  await hosting.context.close();
  await joining.context.close();
}

for (const profile of chosenProfiles()) {
  test(`two browsers stay in step and talk under the ${profile.name} profile`, async ({
    browser,
  }) => {
    const unshape = await shape(profile);
    const guestBrowser = await firefox.launch({ firefoxUserPrefs });
    try {
      const hosting = await pageWithMicrophone(browser);
      const joining = await pageWithMicrophone(guestBrowser);
      const host = hosting.page;
      const guest = joining.page;
      await signIn(host);
      const link = await startSessionWithLink(host);
      await guest.goto(link);
      await join(guest, link);
      try {
        await hostPlays(host, acceptanceFilm(profile.name));
        await talkBothWays(host, guest, { connectsWithinMs: voiceConnectsWithinMs });
        await measuredAgainOnceOnATimingMiss(profile, { host, guest });
      } catch (error) {
        await keepPages([
          ["the host", host],
          ["the guest", guest],
        ]);
        throw error;
      }
      await endSession(host);
      await hosting.context.close();
      await joining.context.close();
    } finally {
      await guestBrowser.close();
      await unshape();
    }
  });

  test(`two browsers talk with no film under the ${profile.name} profile`, async ({ browser }) => {
    const unshape = await shape(profile);
    const guestBrowser = await firefox.launch({ firefoxUserPrefs });
    try {
      await talkAlone(
        profile,
        { host: browser, guest: guestBrowser },
        profile.isVoiceBestEffortWithFirefox,
      );
    } finally {
      await guestBrowser.close();
      await unshape();
    }
  });

  // Where voice is best effort with Firefox, which sends no RED, two browsers that both send it are
  // held to the bounds (D263 §2).
  if (profile.isVoiceBestEffortWithFirefox) {
    test(`two Chrome browsers talk with no film under the ${profile.name} profile`, async ({
      browser,
    }) => {
      const unshape = await shape(profile);
      try {
        await talkAlone(profile, { host: browser, guest: browser }, false);
      } finally {
        await unshape();
      }
    });
  }
}

/** The two pages a run compares: the session's host and its guest. */
interface PagePair {
  readonly host: Page;
  readonly guest: Page;
}

/** Both pages' voice statistics as a window starts (voiceReports). */
type VoiceReadings = readonly [Record<string, unknown>[], Record<string, unknown>[]];

/**
 * Runs and measures once (runAndMeasure), and once more where the first missed a timing bound alone,
 * the miss said and kept with the machine's load: a browser this machine did not give the CPU in
 * time missed one seven times in 12 days, each passing when run again, a bound a regression misses
 * twice (F16; the owner, 2027-01-01). The second measures the voice over its own window, so the
 * first's late audio is not counted in it.
 */
async function measuredAgainOnceOnATimingMiss(
  profile: NetworkProfile,
  pages: PagePair,
): Promise<void> {
  try {
    await runAndMeasure(profile, pages);
  } catch (error) {
    if (!isTimingMiss(error)) {
      throw error;
    }
    const missed = (error instanceof Error ? error.message : String(error)).split("\n")[0] ?? "";
    process.stdout.write(
      `${profile.name}: missed a timing bound, measuring again once (F16): ${missed}\n`,
    );
    test
      .info()
      .annotations.push({ type: `${profile.name}: measured again (F16)`, description: missed });
    const voiceBefore = await Promise.all([voiceReports(pages.host), voiceReports(pages.guest)]);
    await runAndMeasure(profile, pages, voiceBefore);
  }
}

/**
 * Plays for the run's minutes, comparing the two players every second from the first moment the
 * guest is in step, and holds the share in step and the voice to D243 §9: the voice since the call
 * began, or since voiceBefore's readings where they are given. Prints the machine's load over the
 * window beside what it measured (F16).
 */
async function runAndMeasure(
  { name: profile, isVoiceBestEffortWithFirefox }: NetworkProfile,
  pages: PagePair,
  voiceBefore?: VoiceReadings,
): Promise<void> {
  const loadMark = markLoad();
  await untilInStep(profile, pages);
  const inStepShare = await sampledInStepShare(profile, pages);
  const load = JSON.stringify(loadSince(loadMark));
  process.stdout.write(`${profile}: the machine's load ${load}\n`);
  test.info().annotations.push({ type: `${profile}: the machine's load`, description: load });
  timingBound(() => {
    expect(inStepShare, `in step within ${String(inStepWithinMs)} ms`).toBeGreaterThanOrEqual(
      inStepAtLeastShare,
    );
  });
  const { host, guest } = pages;
  if (voiceBefore === undefined) {
    await expectVoiceWithinBounds(
      [
        ["the host", host],
        ["the guest", guest],
      ],
      isVoiceBestEffortWithFirefox,
    );
    return;
  }
  const voiceAfter = await Promise.all([voiceReports(host), voiceReports(guest)]);
  expectVoiceMeasureWithinBounds(
    "the host",
    voiceMeasureBetween(voiceBefore[0], voiceAfter[0]),
    isVoiceBestEffortWithFirefox,
  );
  expectVoiceMeasureWithinBounds(
    "the guest",
    voiceMeasureBetween(voiceBefore[1], voiceAfter[1]),
    isVoiceBestEffortWithFirefox,
  );
}

/**
 * Waits for the guest to be in step. Counted from that first moment: joining and loading hold no
 * one up (D246 §6), and are not what the bound is about. Both are to play by then (offsetMs).
 */
async function untilInStep(profile: string, { host, guest }: PagePair): Promise<void> {
  await timingBoundWaited(async () => {
    await expect
      .poll(
        async () => {
          const offset = await offsetMs(host, guest);
          if (offset === undefined) {
            process.stdout.write(`${profile}: waiting for both to play\n`);
            return Number.POSITIVE_INFINITY;
          }
          process.stdout.write(
            `${profile}: waiting for the guest to be in step, ${Math.abs(offset).toFixed(0)} ms apart\n`,
          );
          return Math.abs(offset);
        },
        { timeout: 120_000, intervals: [5000] },
      )
      .toBeLessThanOrEqual(inStepWithinMs);
  });
}

/** Samples the two players every second for the run's minutes: the share of moments in step. */
async function sampledInStepShare(profile: string, { host, guest }: PagePair): Promise<number> {
  // A moment either player does not play, paused or stalled, is a moment out of step (the owner,
  // 2026-12-20); the offsets are those of the moments both played.
  const offsets: number[] = [];
  let notPlaying = 0;
  const endsAtMs = Date.now() + acceptanceMinutes() * 60_000;
  while (Date.now() < endsAtMs) {
    const offset = await offsetMs(host, guest);
    if (offset === undefined) {
      notPlaying += 1;
    } else {
      offsets.push(Math.abs(offset));
    }
    await host.waitForTimeout(sampleEveryMs);
  }
  const samples = offsets.length + notPlaying;
  const inStepShare = offsets.filter((offset) => offset <= inStepWithinMs).length / samples;
  const measured = JSON.stringify({
    samples,
    notPlaying,
    inStepShare,
    medianMs: percentile(offsets, 0.5),
    p95Ms: percentile(offsets, 0.95),
    maxMs: Math.max(...offsets),
  });
  // Printed as well as kept: an hour and a half's run is read from its output.
  process.stdout.write(`${profile}: in step ${measured}\n`);
  test.info().annotations.push({ type: `${profile}: in step`, description: measured });
  return inStepShare;
}
