// SPDX-License-Identifier: MPL-2.0

/**
 * The parts released apart, tested against each other's releases (D586 §2): the loader ships with the
 * discovery and the client with each core, so a household's pair may be of two releases. For each
 * release ORPHEUM_CROSS_RELEASES names, this source's client runs under that release's loader, and
 * that release's client under this source's loader: a person invited as an admin registers and is
 * signed in through the discovery, the shell is drawn, and the Update page is reached. A page is never
 * black (§1): a failure says what the page shows, the could-not-start page's words, or that it shows
 * nothing. v0.8.18's client under v0.8.17's loader drew a black page (the owner's production,
 * 2026-11-29). The browser tier's config runs it alone when ORPHEUM_CROSS_RELEASES is set, as a release
 * is prepared, and never otherwise (playwright.config.ts). The release's part is served by this source's binary from its built client
 * (released-builds.ts), so the release's client meets this source's core: it is the loader's protocol
 * between them that is tested here, the API's window by its own tests (D273 §6).
 */

import { expect, request, test, type Page } from "@playwright/test";

import {
  connectAndClaim,
  invitationThrough,
  ownersToken,
  registerAndOpenFilms,
  startDiscovery,
} from "./discovery-pages.ts";
import {
  isSpokenByThisCore,
  releasedClient,
  releasedProtocolVersion,
  releasedTags,
} from "./released-builds.ts";
import { startServer } from "./server.ts";

/** One way to pair a release with this source: whose loader the discovery serves, whose client the core. */
interface Pairing {
  readonly name: string;
  readonly title: (tag: string) => string;
  /** The built client the discovery serves as its loader, undefined for this source's own. */
  readonly loader: (tag: string) => string | undefined;
  /** The built client the core serves, undefined for this source's own. */
  readonly client: (tag: string) => string | undefined;
  /**
   * Whether this source's core refuses the page of the pairing: a release's client of a protocol
   * version the core no longer speaks (D675 §3). It then says so and offers the core's own, and is
   * never black; no household's core serves another release's client, so this is all it owes.
   */
  readonly isRefusedByTheCore: (tag: string) => boolean;
}

const pairings: readonly Pairing[] = [
  {
    name: "old-loader",
    title: (tag) => `this source's client runs under ${tag}'s loader`,
    loader: releasedClient,
    client: () => undefined,
    isRefusedByTheCore: () => false,
  },
  {
    name: "old-client",
    title: (tag) => `${tag}'s client runs under this source's loader`,
    loader: () => undefined,
    client: releasedClient,
    isRefusedByTheCore: (tag) => !isSpokenByThisCore(releasedProtocolVersion(tag)),
  },
];

/**
 * How long the steps may take, well inside the test's own timeout: a step waiting on what a page that
 * could not start never draws is stopped while the page is still there to be read.
 */
const stepsTimeoutMs = 60_000;

/** Rejects once stepsTimeoutMs has passed, saying the steps took too long. */
async function stepsTimedOut(): Promise<never> {
  return await new Promise((_resolve, reject) => {
    setTimeout(() => {
      reject(new Error(`the steps took more than ${String(stepsTimeoutMs / 1000)} s`));
    }, stepsTimeoutMs).unref();
  });
}

/**
 * Runs steps on page, and when one fails, or they take more than stepsTimeoutMs, says what the page
 * shows: the could-not-start page's words, or that it is black, showing nothing (D586 §1). After them
 * the page still shows words.
 */
async function neverBlack(page: Page, steps: () => Promise<void>): Promise<void> {
  const shown = async (): Promise<string> =>
    (
      await page
        .locator("body")
        .innerText({ timeout: 5_000 })
        .catch(() => "")
    ).trim();
  try {
    await Promise.race([steps(), stepsTimedOut()]);
  } catch (error) {
    const words = await shown();
    const what = words === "" ? "the page is black: it shows nothing" : `the page shows:\n${words}`;
    throw new Error(`${what}\n\n${String(error)}`, { cause: error });
  }
  expect(await shown(), "the page is black: it shows nothing").not.toBe("");
}

/**
 * Presses Connect where a release's loader asks for it: a link opened on that page before D767, and
 * opens on what it is for since, so a later release's loader asks nothing.
 */
async function pressesConnectIfAsked(page: Page): Promise<void> {
  const connect = page.getByRole("button", { name: "Connect" });
  await expect(connect.or(page.getByLabel("Your name"))).toBeVisible({ timeout: 30_000 });
  if (await connect.isVisible()) {
    await connect.click();
  }
}

/** Registers name, opens Films, and loads the Update page by its address. */
async function reachesUpdate(page: Page, name: string, link: string): Promise<void> {
  // Signed in once registered; the shell's Films is pressed.
  await registerAndOpenFilms(page, name);
  // Loaded again at the Update page's address: the loader finds the core by the session it keeps.
  await page.goto(`${new URL(link).origin}/update`);
  await expect(page.getByRole("heading", { name: "How to update" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/This server runs/u)).toBeVisible();
}

/**
 * Registers name as far as the page lets it, and sees the page say it and the server cannot
 * work together and how to get the server's own, with a button to press (the owner, 2026-12-13: the refusal is this pairing's pass where
 * the release's protocol version is one the core no longer speaks).
 */
async function saysItIsTooOld(page: Page, name: string): Promise<void> {
  // The refusal may stand over the shell before Films can be pressed: the steps' own end is not awaited.
  void registerAndOpenFilms(page, name).catch(() => undefined);
  // A release's own wording of the refusal differs; each ends on the way out, which is what is owed.
  await expect(page.getByText(/to get the server's own/u)).toBeVisible({
    timeout: 50_000,
  });
  await expect(page.getByRole("button", { name: "OK" })).toBeVisible();
}

for (const tag of releasedTags()) {
  for (const pairing of pairings) {
    test(`${pairing.title(tag)}: an admin signs in, the shell is drawn, and the Update page is reached`, async ({
      page,
    }) => {
      const project = test.info().project.name;
      const stopServer = await startServer([], {
        shouldMakeSpecFilms: false,
        logName: `cross-release-${tag}-${pairing.name}-${project}`,
        webClient: pairing.client(tag),
        // The browser reaches the core over WebRTC from this machine's own address: home, so the
        // admin it signs in administers (D297 §6), as at a house.
        isOnTheMachinesNetwork: true,
      });
      const discovery = await startDiscovery({ webClient: pairing.loader(tag) });
      const api = await request.newContext();
      try {
        const token = await ownersToken(api);
        await connectAndClaim(api, token, discovery.address);
        const link = await invitationThrough(api, token, discovery);
        await neverBlack(page, async () => {
          await page.goto(link);
          if (pairing.loader(tag) !== undefined) {
            await pressesConnectIfAsked(page);
          }
          await (pairing.isRefusedByTheCore(tag)
            ? saysItIsTooOld(page, `admin-${project}`)
            : reachesUpdate(page, `admin-${project}`, link));
        });
      } finally {
        await api.dispose();
        discovery.process.kill();
        await stopServer();
      }
    });
  }
}
