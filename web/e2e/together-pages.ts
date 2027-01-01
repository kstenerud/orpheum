// SPDX-License-Identifier: MPL-2.0

/**
 * What Watch Together's browser tests do to their pages: the host's session and link, the guest's
 * joining, the host's film, and each page's voice call, measured from its own WebRTC statistics.
 */

import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { test } from "./browser-map.ts";
import {
  thePill,
  litPill,
  openAnyFilm,
  openFilm,
  playerVideo,
  playFromTheStart,
  sessionSheet,
  shownOverTheFilm,
} from "./pages.ts";

/** D243 §9: voice one-way under 300 ms, and audible loss under 2%. */
const voiceOneWayAtMostMs = 300;
const voiceConcealedAtMostShare = 0.02;

/** D243 §9: two clients in step are within 200 ms of each other. */
export const inStepWithinMs = 200;

/**
 * How far a follower correcting by seeks alone is in step (the owner, 2026-12-26, for F4): the drift
 * it leaves alone, startingTuning's seekOnlyLeaveDriftUpToMs (D268 §2). A rate change timed as too
 * costly makes a follower seek-only, and it then sends no correction under this.
 */
export const seekOnlyInStepWithinMs = 400;

// A correction a follower notes (together-notes.ts): its kind, and the drift or rate it names; a
// buffering note also its cause, how much it had loaded ahead and how long since its rate changed.
const correctionNote = new RegExp(
  [
    '"kind":"(nudged|sought|correctsBySeeks|buffering)"',
    '"why":"[\\w-]+"',
    '"(driftMs|rate|returnCostMs|loadedAheadMs|sinceRateChangeMs)":(-?[\\d.]+)',
  ].join("|"),
  "gu",
);

/**
 * What a page's Watch Together follower has said of its corrections since `forget` was last called,
 * read off the frames its socket sends (together-notes.ts): whether it went seek-only (its
 * correctsBySeeks note), and each correction note's kind with the drift and rate it named, for a
 * failure to show whether the follower corrected at all (F4). Watched from before the page opens the
 * session.
 */
export function watchCorrections(page: Page): {
  readonly forget: () => void;
  readonly wentSeekOnly: () => boolean;
  readonly notes: () => readonly string[];
} {
  let notes: string[] = [];
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string" || !payload.includes('"kind":')) {
        return;
      }
      const found = [...payload.matchAll(correctionNote)];
      if (found.some((match) => match[1] !== undefined)) {
        notes.push(found.map(([text]) => text.replaceAll('"', "")).join(" "));
      }
    });
  });
  return {
    forget: () => {
      notes = [];
    },
    wentSeekOnly: () => notes.some((note) => note.includes("kind:correctsBySeeks")),
    notes: () => notes,
  };
}

/** Where a page's player is, and when it was read, on the machine's clock both pages share. */
async function positionOf(
  page: Page,
): Promise<{ sampledAtMs: number; positionMs: number; isPlaying: boolean }> {
  return await playerVideo(page).evaluate((video: HTMLVideoElement) => ({
    sampledAtMs: Date.now(),
    positionMs: video.currentTime * 1000,
    isPlaying: !video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA,
  }));
}

/**
 * How far apart the two players are, in ms: each one's position taken back to a common moment
 * along its own clock, the group playing at rate 1. Undefined while either does not play, paused
 * or stalled with nothing loaded ahead: two players standing at 0 are as near as two in step (the
 * owner, 2026-12-20).
 */
export async function offsetMs(host: Page, guest: Page): Promise<number | undefined> {
  const [hostAt, guestAt] = await Promise.all([positionOf(host), positionOf(guest)]);
  if (!hostAt.isPlaying || !guestAt.isPlaying) {
    return undefined;
  }
  return hostAt.positionMs - hostAt.sampledAtMs - (guestAt.positionMs - guestAt.sampledAtMs);
}

/**
 * Opens Watch Together's dialog over a film's page, where a session is started (D722 §6), and
 * where the bar of one this tab hosts stands, its card leading to the dialog that runs it (§7).
 */
async function openTogether(host: Page): Promise<void> {
  await openAnyFilm(host);
  await openTogetherHere(host);
}

/** The invite Watch Together opens on where no session is on, its Make link starting one (D740's slice 5). */
export function inviteDialog(page: Page): ReturnType<Page["locator"]> {
  return page.getByRole("region", { name: "Invite someone to watch with you" });
}

/**
 * Opens the session sheet over a film's page by the pill, Play having no picker (D752 §4,
 * D755 §3, D766 §3): its Watching with holds the session where one is on, and where none is, its
 * Invite someone, pressed here, draws the invite in its place.
 */
export async function openTogetherHere(host: Page): Promise<void> {
  await expect(thePill(host)).toBeVisible({ timeout: 30_000 });
  await thePill(host).click();
  const sheet = sessionSheet(host);
  const end = sheet.getByRole("button", { name: "End session for everyone" });
  const invite = sheet.getByRole("button", { name: "Invite someone", exact: true });
  await expect(invite.or(end).first()).toBeVisible();
  if (!(await end.isVisible())) {
    await invite.click();
  }
}

/** Makes Anna's link in the invite, open over the host's page, and reads it from the link shown. */
export async function makeAnnasLink(host: Page): Promise<string> {
  await inviteDialog(host).getByLabel("Who is it for?").fill("Anna");
  await host.getByRole("button", { name: "Make link" }).click();
  // The link's text is folded under Show the link, under its QR code and Copy link.
  await host.getByRole("region", { name: "The link for Anna" }).getByText("Show the link").click();
  const link = host.locator("output.watch-together__url");
  await expect(link).toContainText("#");
  return (await link.textContent()) ?? "";
}

/**
 * Ends the host's session from Watch Together's dialog, open over their page, which closes it, and
 * nothing opens it again (D385's Also).
 */
async function endFromTheDialog(host: Page): Promise<void> {
  await host.getByRole("button", { name: "End session for everyone" }).click();
  await host.getByRole("button", { name: "End it" }).click();
  await expect(sessionSheet(host)).toHaveCount(0);
  await expect(thePill(host)).not.toHaveClass(/session-chip--lit/u);
}

/**
 * The host's session, started by making one link for Anna in the invite Watch Together opens on
 * where none is on (D740's slice 5).
 */
export async function startSessionWithLink(host: Page): Promise<string> {
  await openTogether(host);
  // A session an earlier test left open, one failing before it ended it, is the host's on every
  // device signed in (D267 §2): the screen shows it, not the invite. It is ended first.
  const end = host.getByRole("button", { name: "End session for everyone" });
  await expect(inviteDialog(host).or(end)).toBeVisible();
  if (await end.isVisible()) {
    await endFromTheDialog(host);
    await openTogetherHere(host);
  }
  return await makeAnnasLink(host);
}

/** Ends the host's session, so the next test, or the next browser's run, starts with none. */
export async function endSession(host: Page): Promise<void> {
  await openTogether(host);
  await endFromTheDialog(host);
}

/** The guest joins by link with their name, asked nothing of how they hear the film (D336 §4). */
export async function join(guest: Page, link: string): Promise<void> {
  await guest.getByLabel("Your name").fill("Anna");
  await guest.getByRole("button", { name: "Join" }).click();
  // Joined, on the revamped page with the bar, whose sheet works the session, as a signed-in
  // guest's is (the link guest's page, D782 §2).
  await expect(thePill(guest)).toBeVisible();
  expect(guest.url()).not.toContain(link.slice(link.indexOf("#") + 1));
}

/**
 * A guest signed in here joins by link: asked no name, told the one they join as, their account's
 * (the owner, 2026-12-04).
 */
export async function joinSignedIn(guest: Page, link: string): Promise<void> {
  // The first sight of the join page waits as openTogetherHere's first sight of the bar does: the
  // loader's code comes in waves that each wait 1 s on the worker's path query, about 3 s alone and
  // past 5 s under the full tier's load (flakes.md F15; the owner, 2026-12-29).
  await expect(guest.getByText(/You'll join as /)).toBeVisible({ timeout: 30_000 });
  await expect(guest.getByLabel("Your name")).toHaveCount(0);
  await guest.getByRole("button", { name: "Join" }).click();
  // Joined, in the shell with the bar, no panel of the session's own (D782 §2).
  await expect(thePill(guest)).toBeVisible();
  expect(guest.url()).not.toContain(link.slice(link.indexOf("#") + 1));
}

/** The host plays film, which goes on for everyone in the session. */
export async function hostPlays(host: Page, film: string): Promise<void> {
  await openFilm(host, film);
  await playFromTheStart(host).click();
  await expect(playerVideo(host)).toHaveCount(1, { timeout: 30_000 });
  await litPill(host);
}

/**
 * The page's one Talk in sight: the bar's, the panel's on a page a guest by link holds alone
 * (D782 §2), or on a Play page, which draws no bar (D913 §2), the player's overlay's, shown first
 * by the pointer over the film as a person's would; a hidden one is not pressed.
 */
async function talkInSight(page: Page): Promise<ReturnType<Page["locator"]>> {
  if ((await playerVideo(page).count()) > 0) {
    await shownOverTheFilm(page, "Talk");
  }
  return page.locator(".together-voice__talk:visible").first();
}

/** What one browser's voice call measures, from its own WebRTC statistics. */
export interface VoiceMeasure {
  readonly roundTripMs: number;
  /** How long the jitter buffer held the audio, on average, and what it aimed at, on average. */
  readonly jitterBufferMs: number;
  readonly jitterBufferTargetMs: number;
  /** The share of samples concealed apart from silence: what a listener hears go missing. */
  readonly concealedShare: number;
  readonly samplesReceived: number;
  /** Packets never received, packets that arrived too late to play, and those FEC recovered. */
  readonly packetsLost: number;
  readonly packetsLate: number;
  readonly fecPacketsReceived: number;
  /** How the call reached the other side: "direct", or the relay's "udp", "tcp" or "tls". */
  readonly path: string;
}

/** Keeps every RTCPeerConnection the page makes, so its statistics can be read. */
async function keepPeers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Original = window.RTCPeerConnection;
    const kept: RTCPeerConnection[] = [];
    Reflect.set(window, "keptPeers", kept);
    window.RTCPeerConnection = class extends Original {
      constructor(config?: RTCConfiguration) {
        super(config);
        kept.push(this);
      }
    };
  });
}

/** The page's voice call, measured from its own WebRTC statistics (voiceMeasureOf). */
async function measureVoice(page: Page): Promise<VoiceMeasure> {
  return voiceMeasureOf(await voiceReports(page));
}

/** The reports of the page's connected voice call's statistics, as they are now. */
export async function voiceReports(page: Page): Promise<Record<string, unknown>[]> {
  return await page.evaluate(async () => {
    const kept: unknown = Reflect.get(window, "keptPeers");
    // The call is the connection carrying audio: a page on the discovery's origin that reached its
    // core over WebRTC holds that transport's connections too, with data channels alone.
    const peer = (Array.isArray(kept) ? kept : []).find(
      (each: unknown): each is RTCPeerConnection =>
        each instanceof RTCPeerConnection &&
        each.connectionState === "connected" &&
        each.getReceivers().some((receiver) => receiver.track.kind === "audio"),
    );
    if (peer === undefined) {
      throw new Error("no voice call connected");
    }
    const all: Record<string, unknown>[] = [];
    (await peer.getStats()).forEach((report: Record<string, unknown>) => {
      all.push({ ...report });
    });
    return all;
  });
}

/**
 * A call's measure between two readings of its reports: what its statistics, which count from the
 * call's start, added from before to after, so a window with no film beside it is measured alone.
 */
export function voiceMeasureBetween(
  before: readonly Record<string, unknown>[],
  after: readonly Record<string, unknown>[],
): VoiceMeasure {
  const counted = (reports: readonly Record<string, unknown>[]): Record<string, unknown>[] =>
    reports.map((report) => ({ ...report }));
  const inboundOf = (reports: readonly Record<string, unknown>[]): Record<string, unknown> =>
    reports.find((report) => report["type"] === "inbound-rtp" && report["kind"] === "audio") ?? {};
  const was = inboundOf(before);
  const window = counted(after).map((report) => {
    if (report["type"] !== "inbound-rtp" || report["kind"] !== "audio") {
      return report;
    }
    const since: Record<string, unknown> = { ...report };
    for (const key of [
      "jitterBufferDelay",
      "jitterBufferTargetDelay",
      "jitterBufferEmittedCount",
      "totalSamplesReceived",
      "concealedSamples",
      "silentConcealedSamples",
      "packetsLost",
      "packetsDiscarded",
      "fecPacketsReceived",
    ]) {
      const now = report[key];
      const then = was[key];
      if (typeof now === "number" && typeof then === "number") {
        since[key] = now - then;
      }
    }
    return since;
  });
  return voiceMeasureOf(window);
}

/** A call's measure from its statistics' reports: its audio's, its chosen path's. */
function voiceMeasureOf(reports: readonly Record<string, unknown>[]): VoiceMeasure {
  const number = (report: Record<string, unknown> | undefined, key: string): number => {
    const value = report?.[key];
    return typeof value === "number" ? value : Number.NaN;
  };
  const audio = (type: string): Record<string, unknown> | undefined =>
    reports.find((report) => report["type"] === type && report["kind"] === "audio");
  const inbound = audio("inbound-rtp");
  const emitted = number(inbound, "jitterBufferEmittedCount");
  const samplesReceived = number(inbound, "totalSamplesReceived");
  const silent = number(inbound, "silentConcealedSamples");
  const audible = number(inbound, "concealedSamples") - (Number.isNaN(silent) ? 0 : silent);
  const pair = reports.find(
    (report) =>
      report["type"] === "candidate-pair" &&
      report["nominated"] === true &&
      report["state"] === "succeeded",
  );
  const local = reports.find((report) => report["id"] === pair?.["localCandidateId"]);
  const protocol = local?.["relayProtocol"];
  const relayed = typeof protocol === "string" ? protocol : "relay";
  return {
    roundTripMs: number(audio("remote-inbound-rtp"), "roundTripTime") * 1000,
    jitterBufferMs: (number(inbound, "jitterBufferDelay") / emitted) * 1000,
    jitterBufferTargetMs: (number(inbound, "jitterBufferTargetDelay") / emitted) * 1000,
    concealedShare: audible / samplesReceived,
    samplesReceived: Number.isNaN(samplesReceived) ? 0 : samplesReceived,
    packetsLost: number(inbound, "packetsLost"),
    packetsLate: number(inbound, "packetsDiscarded"),
    fecPacketsReceived: number(inbound, "fecPacketsReceived"),
    path: local?.["candidateType"] === "relay" ? relayed : "direct",
  };
}

/** A page whose browser hands it a fake microphone without asking. */
export async function pageWithMicrophone(
  browser: Browser,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  if (browser.browserType().name() === "chromium") {
    await context.grantPermissions(["microphone"]);
  }
  const page = await context.newPage();
  await keepPeers(page);
  return { context, page };
}

/**
 * Each named page's voice, measured and held to D243 §9's bounds (expectVoiceMeasureWithinBounds).
 */
export async function expectVoiceWithinBounds(
  pages: readonly (readonly [string, Page])[],
  isBestEffort = false,
): Promise<void> {
  for (const [who, page] of pages) {
    expectVoiceMeasureWithinBounds(who, await measureVoice(page), isBestEffort);
  }
}

/**
 * Each named page hears voice within heardWithinMs, held best effort (only heard at all) once it
 * does: a test whose claim is that voice arrives, not how well, waits for it rather than a fixed
 * time (the browser test audit, 2026-10-18).
 */
export async function expectHeard(
  pages: readonly (readonly [string, Page])[],
  heardWithinMs = 30_000,
): Promise<void> {
  for (const [who, page] of pages) {
    await expect
      .poll(async () => (await measureVoice(page)).samplesReceived, {
        message: `${who} heard nothing`,
        timeout: heardWithinMs,
      })
      .toBeGreaterThan(0);
  }
  await expectVoiceWithinBounds(pages, true);
}

/**
 * A voice's measure, printed and held to D243 §9's bounds: heard at all, one-way (half the round
 * trip plus the jitter buffer) under 300 ms, and under 2% of its samples concealed apart from
 * silence. Best effort, as voice is on a congested link (D261 §7), only heard at all is held.
 */
export function expectVoiceMeasureWithinBounds(
  who: string,
  measured: VoiceMeasure,
  isBestEffort: boolean,
): void {
  process.stdout.write(`${who}'s voice: ${JSON.stringify(measured)}\n`);
  test.info().annotations.push({ type: `${who}'s voice`, description: JSON.stringify(measured) });
  expect(measured.samplesReceived, `${who} heard nothing`).toBeGreaterThan(0);
  if (isBestEffort) {
    return;
  }
  const oneWayMs = measured.roundTripMs / 2 + measured.jitterBufferMs;
  timingBound(() => {
    expect(oneWayMs, `${who}'s one-way delay`).toBeLessThan(voiceOneWayAtMostMs);
    expect(measured.concealedShare, `${who}'s concealed share`).toBeLessThan(
      voiceConcealedAtMostShare,
    );
  });
}

/** The failures timingBound marked: a bound a starved machine can miss (F16). */
const timingMisses = new WeakSet<object>();

/** Marks error as a timing miss (timingBound) and rethrows it as it was. */
function markedTimingMiss(error: unknown): never {
  if (typeof error === "object" && error !== null) {
    timingMisses.add(error);
  }
  throw error;
}

/**
 * Runs checks of a timing bound (how far apart, how late, how much concealed), marking the failure
 * they throw as a timing miss, rethrown as it was: what a browser not given the CPU in time misses,
 * where a failure to load, join or hear at all is not (F16).
 */
export function timingBound(checks: () => void): void {
  try {
    checks();
  } catch (error) {
    markedTimingMiss(error);
  }
}

/** timingBound, for checks that wait (a poll). */
export async function timingBoundWaited(checks: () => Promise<void>): Promise<void> {
  try {
    await checks();
  } catch (error) {
    markedTimingMiss(error);
  }
}

/** Whether error is a timing bound's miss (timingBound). */
export function isTimingMiss(error: unknown): boolean {
  return typeof error === "object" && error !== null && timingMisses.has(error);
}

/**
 * Presses Talk until voice is on, as a person whose press missed would press again: the lines
 * above the voice controls appear as the film starts and can move Talk from under a press made at
 * that moment; a guest's voice stayed off with nothing said, its press never reaching the page, in
 * two acceptance runs on 2026-10-07.
 */
async function turnVoiceOn(page: Page): Promise<void> {
  // Looked at, as the person pressing it looks at their page: Firefox lists a page's devices only
  // once it has the focus, so the bar's Talk, shown where a microphone is listed, waits for it
  // (idiosyncrasies.md, "Firefox lists no devices to a page without the focus").
  await page.bringToFront();
  await expect(async () => {
    const talk = await talkInSight(page);
    if ((await talk.getAttribute("aria-pressed")) !== "true" && (await talk.isEnabled())) {
      await talk.click();
    }
    await expect(await talkInSight(page)).toHaveAttribute("aria-pressed", "true", {
      timeout: 2000,
    });
  }).toPass({ timeout: 30_000 });
}

/** How a call is waited for: how long its set-up may take. */
interface Hearing {
  readonly connectsWithinMs?: number;
}

/**
 * Both turn voice on, and each hears the other connected within connectsWithinMs: a call's set-up
 * retries through a lossy network, and took over 30 s under the congested profile.
 */
export async function talkBothWays(
  host: Page,
  guest: Page,
  { connectsWithinMs = 30_000 }: Hearing = {},
): Promise<void> {
  await turnVoiceOn(host);
  await turnVoiceOn(guest);
  await expectHearing(host, guest, { connectsWithinMs });
}

/**
 * Each page hears the other connected within connectsWithinMs: every page hears voice from the
 * start, whoever talks (D281 §1). Read from the page's own call, connected and carrying audio in:
 * a film's page says nothing of the voice beyond Talk (D782 §2).
 */
export async function expectHearing(
  host: Page,
  guest: Page,
  { connectsWithinMs = 30_000 }: Hearing = {},
): Promise<void> {
  for (const page of [host, guest]) {
    await expect(async () => {
      await voiceReports(page);
    }).toPass({ timeout: connectsWithinMs });
  }
}

/**
 * The Talk button's ring moves with the voice going out while its person talks (D281 §7): it read
 * the call's statistics, as an iPhone's microphone meter reads zeros (the owner, 2026-10-11).
 */
export async function expectTalkRingMoves(page: Page): Promise<void> {
  // Firefox's fake microphone gives the ring nothing to read here, the committed code reading 0 as
  // the new one does, though the owner's Firefox moves it: the ring is held in Chromium alone.
  if (test.info().project.name !== "chromium") {
    return;
  }
  await expect(async () => {
    const level = await (
      await talkInSight(page)
    ).evaluate((button: HTMLElement) => Number(button.style.getPropertyValue("--level")));
    expect(level).toBeGreaterThan(0);
  }).toPass({ timeout: 10_000 });
}

/** Turns this page's voice on alone: its person talks, and the others only listen (D281 §1). */
export async function talkAlone(page: Page): Promise<void> {
  await turnVoiceOn(page);
}
